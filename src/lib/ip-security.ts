import { getCloudflareBindings } from "./cloudflare";

const DAY = 24 * 60 * 60 * 1000;
const VISIT_RETENTION = 30 * DAY;
const CACHE_TTL = DAY;
const FAILED_CACHE_TTL = 5 * 60 * 1000;
const VISIT_DUPLICATE_WINDOW = 15 * 60 * 1000;
const MAX_VISITS_PER_DAY = 1000;
const MAX_USER_AGENT_LENGTH = 512;
const MAX_VPNAPI_LOOKUPS_PER_DAY = 800;
const ipLookupDayCleanup = { day: "" };

export interface IpSecurityData {
  lookupStatus: "checked" | "unavailable" | "not_configured";
  security: {
    vpn: boolean;
    proxy: boolean;
    tor: boolean;
    relay: boolean;
    residential_proxy?: boolean;
    crawler?: boolean;
  } | null;
  location: {
    city?: string;
    region?: string;
    country?: string;
    country_code?: string;
    timezone?: string;
  } | null;
  network: {
    name?: string;
    autonomous_system_organization?: string;
    autonomous_system_number?: string | number;
    asn?: string | number;
    route?: string;
  } | null;
}

export interface IpVisit extends IpSecurityData {
  id: number;
  ip: string;
  paths: string[];
  userAgent: string | null;
  visitedAt: number;
}

export interface IpBan {
  ip: string;
  reason: string;
  createdAt: number;
  createdBy: string;
}

type JsonRecord = Record<string, unknown>;

const pendingLookups = new Map<string, Promise<IpSecurityData>>();

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function scalarField(value: unknown): string | number | undefined {
  return typeof value === "string" || typeof value === "number" ? value : undefined;
}

function parseProviderResponse(value: unknown): Omit<IpSecurityData, "lookupStatus"> | null {
  if (!isRecord(value) || !isRecord(value.security)) return null;
  const { security } = value;
  if (
    typeof security.vpn !== "boolean" ||
    typeof security.proxy !== "boolean" ||
    typeof security.tor !== "boolean" ||
    typeof security.relay !== "boolean"
  ) {
    return null;
  }

  const location = isRecord(value.location) ? value.location : {};
  const network = isRecord(value.network) ? value.network : {};

  return {
    security: {
      vpn: security.vpn,
      proxy: security.proxy,
      tor: security.tor,
      relay: security.relay,
      ...(typeof security.residential_proxy === "boolean"
        ? { residential_proxy: security.residential_proxy }
        : {}),
      ...(typeof security.crawler === "boolean" ? { crawler: security.crawler } : {}),
    },
    location: {
      ...(stringField(location.city) ? { city: stringField(location.city) } : {}),
      ...(stringField(location.region) ? { region: stringField(location.region) } : {}),
      ...(stringField(location.country) ? { country: stringField(location.country) } : {}),
      ...(stringField(location.country_code)
        ? { country_code: stringField(location.country_code) }
        : {}),
      ...(stringField(location.timezone ?? location.time_zone)
        ? { timezone: stringField(location.timezone ?? location.time_zone) }
        : {}),
    },
    network: {
      ...(stringField(network.name)
        ? { name: stringField(network.name) }
        : {}),
      ...(stringField(network.autonomous_system_organization)
        ? { autonomous_system_organization: stringField(network.autonomous_system_organization) }
        : {}),
      ...(scalarField(network.autonomous_system_number)
        ? { autonomous_system_number: scalarField(network.autonomous_system_number) }
        : {}),
      ...(scalarField(network.asn) ? { asn: scalarField(network.asn) } : {}),
      ...(stringField(network.route) ? { route: stringField(network.route) } : {}),
    },
  };
}

export function normalizeIp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const ip = value.trim();
  if (!ip || ip.length > 45 || /[%\s/]/.test(ip)) return null;

  if (!ip.includes(":")) {
    const octets = ip.split(".");
    if (
      octets.length !== 4 ||
      octets.some(
        (octet) =>
          !/^\d{1,3}$/.test(octet) ||
          Number(octet) > 255 ||
          String(Number(octet)) !== octet
      )
    ) {
      return null;
    }
    return ip;
  }

  try {
    const hostname = new URL(`http://[${ip}]/`).hostname;
    return hostname.slice(1, -1).toLowerCase();
  } catch {
    return null;
  }
}

export function normalizeVisitPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    return "/";
  }
  const path = value.split(/[?#]/, 1)[0].slice(0, 200);
  return /[\u0000-\u001f]/.test(path) ? "/" : path || "/";
}

async function lookupIpSecurity(ip: string): Promise<IpSecurityData> {
  const pending = pendingLookups.get(ip);
  if (pending) return pending;

  const lookup = fetchIpSecurity(ip);
  pendingLookups.set(ip, lookup);
  try {
    return await lookup;
  } finally {
    pendingLookups.delete(ip);
  }
}

async function fetchIpSecurity(ip: string): Promise<IpSecurityData> {
  const { DB, VPNAPI_API_KEY } = await getCloudflareBindings();
  const now = Date.now();
  const cached = await DB.prepare(
    "SELECT expires_at, data FROM site_ip_security_cache WHERE ip = ?"
  ).bind(ip).first<{ expires_at: number; data: string }>();

  if (cached && cached.expires_at > now) {
    try {
      return JSON.parse(cached.data) as IpSecurityData;
    } catch (error) {
      console.error("[IP security] Cached VPNAPI response is invalid:", error);
    }
  }

  if (!VPNAPI_API_KEY) {
    return { lookupStatus: "not_configured", security: null, location: null, network: null };
  }

  const day = new Date(now).toISOString().slice(0, 10);
  if (ipLookupDayCleanup.day !== day) {
    await DB.prepare("DELETE FROM site_ip_security_lookups WHERE lookup_day < ?")
      .bind(day)
      .run();
    ipLookupDayCleanup.day = day;
  }

  const reservation = await DB.prepare(
    "INSERT INTO site_ip_security_lookups (lookup_day, ip, reserved_at) SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM site_ip_security_lookups WHERE lookup_day = ?) < ? ON CONFLICT(lookup_day, ip) DO NOTHING"
  ).bind(day, ip, now, day, MAX_VPNAPI_LOOKUPS_PER_DAY).run();
  if (reservation.meta?.changes !== 1) {
    const existingReservation = await DB.prepare(
      "SELECT 1 AS reserved FROM site_ip_security_lookups WHERE lookup_day = ? AND ip = ?"
    ).bind(day, ip).first<{ reserved: number }>();
    if (existingReservation) {
      const currentCache = await DB.prepare(
        "SELECT expires_at, data FROM site_ip_security_cache WHERE ip = ?"
      ).bind(ip).first<{ expires_at: number; data: string }>();
      if (currentCache && currentCache.expires_at > now) {
        try {
          return JSON.parse(currentCache.data) as IpSecurityData;
        } catch (error) {
          console.error("[IP security] Cached VPNAPI response is invalid:", error);
        }
      }
      return {
        lookupStatus: "unavailable",
        security: null,
        location: null,
        network: null,
      };
    }

    const unavailable: IpSecurityData = {
      lookupStatus: "unavailable",
      security: null,
      location: null,
      network: null,
    };
    await DB.prepare(
      "INSERT INTO site_ip_security_cache (ip, expires_at, data) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET expires_at = excluded.expires_at, data = excluded.data WHERE site_ip_security_cache.expires_at <= ?"
    ).bind(ip, now + FAILED_CACHE_TTL, JSON.stringify(unavailable), now).run();
    return unavailable;
  }

  let data: IpSecurityData = {
    lookupStatus: "unavailable",
    security: null,
    location: null,
    network: null,
  };
  let expiresAt = now + FAILED_CACHE_TTL;

  try {
    const response = await fetch(
      `https://vpnapi.io/api/${encodeURIComponent(ip)}?key=${encodeURIComponent(VPNAPI_API_KEY)}`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (!response.ok) throw new Error(`VPNAPI returned HTTP ${response.status}`);
    const parsed = parseProviderResponse(await response.json());
    if (!parsed) throw new Error("VPNAPI returned an invalid response");
    data = { lookupStatus: "checked", ...parsed };
    expiresAt = now + CACHE_TTL;
  } catch (error) {
    console.error("[IP security] VPNAPI lookup failed:", error);
  }

  await DB.prepare(
    "INSERT INTO site_ip_security_cache (ip, expires_at, data) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET expires_at = excluded.expires_at, data = excluded.data"
  ).bind(ip, expiresAt, JSON.stringify(data)).run();

  return data;
}

export async function recordIpVisit(
  ip: string,
  path: string,
  userAgent?: string | null
): Promise<void> {
  const { DB } = await getCloudflareBindings();
  const now = Date.now();
  const storedUserAgent = userAgent?.slice(0, MAX_USER_AGENT_LENGTH) || null;
  const dayStart = Date.UTC(
    new Date(now).getUTCFullYear(),
    new Date(now).getUTCMonth(),
    new Date(now).getUTCDate()
  );
  const inserted = await DB.prepare(
    "INSERT INTO site_ip_visits (ip, path, visited_at, user_agent, lookup_status, security, location, network) SELECT ?, ?, ?, ?, 'unavailable', NULL, NULL, NULL WHERE (SELECT COUNT(*) FROM site_ip_visits WHERE visited_at >= ?) < ? AND NOT EXISTS (SELECT 1 FROM site_ip_visits WHERE ip = ? AND path = ? AND visited_at > ?) RETURNING id"
  ).bind(
    ip,
    path,
    now,
    storedUserAgent,
    dayStart,
    MAX_VISITS_PER_DAY,
    ip,
    path,
    now - VISIT_DUPLICATE_WINDOW
  ).first<{ id: number }>();
  if (!inserted) return;

  await DB.batch([
    DB.prepare("DELETE FROM site_ip_visits WHERE visited_at < ?").bind(now - VISIT_RETENTION),
    DB.prepare("DELETE FROM site_ip_security_cache WHERE expires_at <= ?").bind(now),
  ]);

  let security: IpSecurityData = {
    lookupStatus: "unavailable",
    security: null,
    location: null,
    network: null,
  };
  try {
    security = await lookupIpSecurity(ip);
  } catch (error) {
    console.error("[IP security] Could not look up visitor security:", error);
  }

  await DB.prepare(
    "UPDATE site_ip_visits SET lookup_status = ?, security = ?, location = ?, network = ? WHERE id = ?"
  ).bind(
    security.lookupStatus,
    security.security ? JSON.stringify(security.security) : null,
    security.location ? JSON.stringify(security.location) : null,
    security.network ? JSON.stringify(security.network) : null,
    inserted.id
  ).run();
}

export async function pruneExpiredIpVisits(): Promise<number> {
  const { DB } = await getCloudflareBindings();
  const result = await DB.prepare("DELETE FROM site_ip_visits WHERE visited_at < ?")
    .bind(Date.now() - VISIT_RETENTION)
    .run();
  return result.meta?.changes ?? 0;
}

function parseJson<T>(value: string | null): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch (error) {
    console.error("[IP security] Stored visit data is invalid:", error);
    return null;
  }
}

export async function getRecentIpVisits(limit = 100): Promise<IpVisit[]> {
  const { DB } = await getCloudflareBindings();
  const now = Date.now();
  const rows = await DB.prepare(
    "SELECT id, ip, path, visited_at, user_agent, lookup_status, security, location, network FROM site_ip_visits WHERE visited_at >= ? ORDER BY visited_at ASC, id ASC"
  ).bind(now - VISIT_RETENTION).all<{
    id: number;
    ip: string;
    path: string;
    visited_at: number;
    user_agent: string | null;
    lookup_status: IpSecurityData["lookupStatus"];
    security: string | null;
    location: string | null;
    network: string | null;
  }>();

  const grouped = new Map<string, { visit: IpVisit; paths: Set<string> }>();
  for (const row of rows.results || []) {
    const group = grouped.get(row.ip);
    if (!group) {
      grouped.set(row.ip, {
        visit: {
          id: row.id,
          ip: row.ip,
          paths: [row.path],
          userAgent: row.user_agent,
          visitedAt: row.visited_at,
          lookupStatus: row.lookup_status,
          security: parseJson<IpSecurityData["security"]>(row.security),
          location: parseJson<IpSecurityData["location"]>(row.location),
          network: parseJson<IpSecurityData["network"]>(row.network),
        },
        paths: new Set([row.path]),
      });
      continue;
    }

    if (!group.paths.has(row.path)) {
      group.paths.add(row.path);
      group.visit.paths.push(row.path);
    }
    if (row.visited_at >= group.visit.visitedAt) {
      group.visit.id = row.id;
      group.visit.userAgent = row.user_agent;
      group.visit.visitedAt = row.visited_at;
      group.visit.lookupStatus = row.lookup_status;
      group.visit.security = parseJson<IpSecurityData["security"]>(row.security);
      group.visit.location = parseJson<IpSecurityData["location"]>(row.location);
      group.visit.network = parseJson<IpSecurityData["network"]>(row.network);
    }
  }

  return [...grouped.values()]
    .map(({ visit }) => visit)
    .sort((a, b) => b.visitedAt - a.visitedAt)
    .slice(0, limit);
}

export async function getIpBans(
  requestedPage = 1,
  pageSize = 25
): Promise<{ bans: IpBan[]; page: number; total: number; totalPages: number }> {
  const { DB } = await getCloudflareBindings();
  const count = await DB.prepare("SELECT COUNT(*) AS total FROM site_ip_bans")
    .first<{ total: number }>();
  const total = count?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), totalPages);
  const rows = await DB.prepare(
    "SELECT ip, reason, created_at, created_by FROM site_ip_bans ORDER BY created_at DESC, ip ASC LIMIT ? OFFSET ?"
  ).bind(pageSize, (page - 1) * pageSize).all<{
    ip: string;
    reason: string;
    created_at: number;
    created_by: string;
  }>();

  return {
    bans: (rows.results || []).map((row) => ({
      ip: row.ip,
      reason: row.reason,
      createdAt: row.created_at,
      createdBy: row.created_by,
    })),
    page,
    total,
    totalPages,
  };
}

export async function isIpBanned(ip: string): Promise<boolean> {
  const { DB } = await getCloudflareBindings();
  const ban = await DB.prepare("SELECT 1 AS banned FROM site_ip_bans WHERE ip = ?")
    .bind(ip)
    .first<{ banned: number }>();
  return !!ban;
}

export async function addIpBan(ip: string, reason: string, createdBy: string): Promise<void> {
  const { DB } = await getCloudflareBindings();
  await DB.prepare(
    "INSERT INTO site_ip_bans (ip, reason, created_at, created_by) VALUES (?, ?, ?, ?) ON CONFLICT(ip) DO UPDATE SET reason = excluded.reason, created_at = excluded.created_at, created_by = excluded.created_by"
  ).bind(ip, reason, Date.now(), createdBy).run();
}

export async function removeIpBan(ip: string): Promise<void> {
  const { DB } = await getCloudflareBindings();
  await DB.prepare("DELETE FROM site_ip_bans WHERE ip = ?").bind(ip).run();
}
