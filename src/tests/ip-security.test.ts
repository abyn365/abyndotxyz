import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { D1Database, D1PreparedStatement, D1Result } from "../lib/cloudflare";
import { createSiteAccessToken } from "../lib/site-access";

interface VisitRow {
  id: number;
  ip: string;
  path: string;
  visited_at: number;
  user_agent: string | null;
  lookup_status: string;
  security: string | null;
  location: string | null;
  network: string | null;
}

interface BanRow {
  ip: string;
  reason: string;
  created_at: number;
  created_by: string;
}

class MemoryStatement implements D1PreparedStatement {
  private values: unknown[] = [];

  constructor(
    private readonly database: MemoryDatabase,
    private readonly query: string
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    this.values = values;
    return this;
  }

  async first<Row>(): Promise<Row | null> {
    if (this.query.includes("FROM site_ip_security_cache")) {
      const [ip] = this.values as [string];
      return (this.database.cache.get(ip) as Row | undefined) || null;
    }

    if (this.query.includes("FROM site_ip_security_lookups WHERE lookup_day = ? AND ip = ?")) {
      const [day, ip] = this.values as [string, string];
      return (this.database.lookupReservations.has(`${day}|${ip}`)
        ? { reserved: 1 }
        : null) as Row | null;
    }

    if (this.query.includes("COUNT(*) AS total FROM site_ip_bans")) {
      return ({ total: this.database.bans.size } as Row);
    }

    if (this.query.includes("FROM site_ip_bans WHERE ip = ?")) {
      if (this.database.failBanLookup) throw new Error("D1 unavailable");
      const [ip] = this.values as [string];
      return (this.database.bans.has(ip) ? { banned: 1 } : null) as Row | null;
    }

    if (this.query.startsWith("INSERT INTO site_ip_visits") && this.query.includes("RETURNING id")) {
      const [ip, path, visitedAt, userAgent, dayStart, limit, duplicateIp, duplicatePath, after] =
        this.values as [string, string, number, string | null, number, number, string, string, number];
      if (
        this.database.visits.filter((visit) => visit.visited_at >= dayStart).length >= limit ||
        this.database.visits.some(
          (visit) =>
            visit.ip === duplicateIp &&
            visit.path === duplicatePath &&
            visit.visited_at > after
        )
      ) {
        return null;
      }

      const row: VisitRow = {
        id: this.database.nextVisitId++,
        ip,
        path,
        visited_at: visitedAt,
        user_agent: userAgent,
        lookup_status: "unavailable",
        security: null,
        location: null,
        network: null,
      };
      this.database.visits.push(row);
      return ({ id: row.id } as Row);
    }

    return null;
  }

  async all<Row>(): Promise<D1Result<Row>> {
    if (this.query.includes("FROM site_ip_bans ORDER BY")) {
      const [limit, offset] = this.values as [number, number];
      const results = [...this.database.bans.values()]
        .sort((a, b) => b.created_at - a.created_at || a.ip.localeCompare(b.ip))
        .slice(offset, offset + limit);
      return { success: true, results: results as Row[] };
    }

    if (this.query.includes("FROM site_ip_visits WHERE visited_at >= ? ORDER BY")) {
      const [visitedAfter] = this.values as [number];
      const results = [...this.database.visits]
        .filter((visit) => visit.visited_at >= visitedAfter)
        .sort((a, b) => a.visited_at - b.visited_at || a.id - b.id);
      return { success: true, results: results as Row[] };
    }

    return { success: true, results: [] };
  }

  async run(): Promise<D1Result<unknown>> {
    if (this.query.startsWith("DELETE FROM site_ip_visits")) {
      const [before] = this.values as [number];
      const previousLength = this.database.visits.length;
      this.database.visits = this.database.visits.filter((visit) => visit.visited_at >= before);
      return {
        success: true,
        meta: { changes: previousLength - this.database.visits.length },
      };
    }

    if (this.query.startsWith("DELETE FROM site_ip_security_cache")) {
      const [before] = this.values as [number];
      for (const [ip, row] of this.database.cache) {
        if (row.expires_at <= before) this.database.cache.delete(ip);
      }
      return { success: true, meta: { changes: 1 } };
    }

    if (this.query.startsWith("DELETE FROM site_ip_security_lookups")) {
      const [beforeDay] = this.values as [string];
      for (const key of this.database.lookupReservations) {
        if (key.split("|", 1)[0] < beforeDay) this.database.lookupReservations.delete(key);
      }
      return { success: true, meta: { changes: 1 } };
    }

    if (this.query.startsWith("INSERT INTO site_ip_security_lookups")) {
      const [day, ip, , quotaDay, limit] = this.values as [string, string, number, string, number];
      const key = `${day}|${ip}`;
      const reservations = [...this.database.lookupReservations].filter((value) =>
        value.startsWith(`${quotaDay}|`)
      ).length;
      if (this.database.lookupReservations.has(key) || reservations >= limit) {
        return { success: true, meta: { changes: 0 } };
      }
      this.database.lookupReservations.add(key);
      return { success: true, meta: { changes: 1 } };
    }

    if (this.query.startsWith("INSERT INTO site_ip_security_cache")) {
      const [ip, expires_at, data] = this.values as [string, number, string];
      this.database.cache.set(ip, { expires_at, data });
      return { success: true, meta: { changes: 1 } };
    }

    if (this.query.startsWith("UPDATE site_ip_visits SET")) {
      const [lookup_status, security, location, network, id] = this.values as [
        string,
        string | null,
        string | null,
        string | null,
        number,
      ];
      const row = this.database.visits.find((visit) => visit.id === id);
      if (row) Object.assign(row, { lookup_status, security, location, network });
      return { success: true, meta: { changes: row ? 1 : 0 } };
    }

    if (this.query.startsWith("INSERT INTO site_ip_bans")) {
      const [ip, reason, created_at, created_by] = this.values as [string, string, number, string];
      this.database.bans.set(ip, { ip, reason, created_at, created_by });
      return { success: true, meta: { changes: 1 } };
    }

    if (this.query.startsWith("DELETE FROM site_ip_bans")) {
      const [ip] = this.values as [string];
      this.database.bans.delete(ip);
      return { success: true, meta: { changes: 1 } };
    }

    return { success: true, meta: { changes: 0 } };
  }
}

class MemoryDatabase implements D1Database {
  cache = new Map<string, { expires_at: number; data: string }>();
  visits: VisitRow[] = [];
  bans = new Map<string, BanRow>();
  lookupReservations = new Set<string>();
  nextVisitId = 1;
  failBanLookup = false;

  prepare(query: string): D1PreparedStatement {
    return new MemoryStatement(this, query);
  }

  async batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]> {
    const results: D1Result<unknown>[] = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }
}

let database = new MemoryDatabase();
let vpnApiKey: string | undefined = "test-key";
let vpnCalls = 0;
const originalFetch = globalThis.fetch;
const originalJwtSecret = process.env.JWT_SECRET;
const originalNodeEnv = process.env.NODE_ENV;
const siteAccessSecret = "ip-security-test-secret";
const contextKey = Symbol.for("__cloudflare-context__");
let previousContext: PropertyDescriptor | undefined;

const ipSecurity = await import("../lib/ip-security");
const { handle } = await import("../hooks.server");

async function runSiteHandle(path: string, ip: string, withAccess = true) {
  const token = withAccess ? await createSiteAccessToken(siteAccessSecret) : undefined;
  const event = {
    url: new URL(path, "https://diri.pp.ua"),
    request: new Request(`https://diri.pp.ua${path}`, {
      headers: { "cf-connecting-ip": ip },
    }),
    cookies: { get: (name: string) => name === "site_access" ? token : undefined },
  } as Parameters<typeof handle>[0]["event"];
  return handle({
    event,
    resolve: async () => new Response(null, { status: 200 }),
  });
}

beforeEach(() => {
  database = new MemoryDatabase();
  vpnApiKey = "test-key";
  vpnCalls = 0;
  process.env.JWT_SECRET = siteAccessSecret;
  previousContext = Object.getOwnPropertyDescriptor(globalThis, contextKey);
  const env = {};
  Object.defineProperties(env, {
    DB: { get: () => database },
    MEDIA: { value: { put: async () => {}, get: async () => null, delete: async () => {} } },
    VPNAPI_API_KEY: { get: () => vpnApiKey },
  });
  Object.defineProperty(globalThis, contextKey, {
    configurable: true,
    value: { env },
  });
  globalThis.fetch = (async () => {
    vpnCalls++;
    return new Response(
      JSON.stringify({
        security: { vpn: false, proxy: false, tor: false, relay: false },
        location: { country: "Indonesia" },
        network: { name: "Example Network" },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  if (originalNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
  else Reflect.set(process.env, "NODE_ENV", originalNodeEnv);
  if (previousContext) {
    Object.defineProperty(globalThis, contextKey, previousContext);
  } else {
    Reflect.deleteProperty(globalThis, contextKey);
  }
});

describe("IP security input normalization", () => {
  test("normalizes valid IPv4 and IPv6 addresses", () => {
    expect(ipSecurity.normalizeIp("192.0.2.1")).toBe("192.0.2.1");
    expect(ipSecurity.normalizeIp("2001:0db8:0:0:0:0:0:1")).toBe("2001:db8::1");
  });

  test("rejects malformed or ambiguous addresses", () => {
    expect(ipSecurity.normalizeIp("127.1")).toBeNull();
    expect(ipSecurity.normalizeIp("127.0.0.01")).toBeNull();
    expect(ipSecurity.normalizeIp("192.0.2.1/24")).toBeNull();
    expect(ipSecurity.normalizeIp("not-an-ip")).toBeNull();
    expect(ipSecurity.normalizeIp(123)).toBeNull();
  });

  test("stores only a same-site pathname, not query strings", () => {
    expect(ipSecurity.normalizeVisitPath("/blog/post?token=private#comments")).toBe("/blog/post");
    expect(ipSecurity.normalizeVisitPath("https://example.com/")).toBe("/");
    expect(ipSecurity.normalizeVisitPath("//example.com/path")).toBe("/");
  });
});

describe("IP security storage and lookups", () => {
  test("prunes only visitor logs older than 30 days", async () => {
    const now = Date.now();
    const expiredVisit: VisitRow = {
      id: 1,
      ip: "192.0.2.30",
      path: "/old",
      visited_at: now - 30 * 24 * 60 * 60 * 1000 - 60_000,
      user_agent: null,
      lookup_status: "checked",
      security: null,
      location: null,
      network: null,
    };
    const recentVisit: VisitRow = {
      ...expiredVisit,
      id: 2,
      ip: "192.0.2.31",
      path: "/recent",
      visited_at: now - 60_000,
    };
    const bannedIp = "192.0.2.32";
    database.visits.push(expiredVisit, recentVisit);
    database.bans.set(bannedIp, {
      ip: bannedIp,
      reason: "keep ban",
      created_at: now,
      created_by: "admin",
    });
    database.cache.set("192.0.2.33", {
      expires_at: now - 60_000,
      data: JSON.stringify({ lookupStatus: "checked" }),
    });

    expect(await ipSecurity.pruneExpiredIpVisits()).toBe(1);
    expect(database.visits).toEqual([recentVisit]);
    expect(database.bans.has(bannedIp)).toBe(true);
    expect(database.cache.has("192.0.2.33")).toBe(true);
  });

  test("uses a cached security result without contacting VPNAPI", async () => {
    const expected = {
      lookupStatus: "checked",
      security: { vpn: true, proxy: false, tor: false, relay: false },
      location: { country: "Indonesia" },
      network: { name: "Cached ISP" },
    };
    database.cache.set("192.0.2.10", {
      expires_at: Date.now() + 60_000,
      data: JSON.stringify(expected),
    });

    await ipSecurity.recordIpVisit("192.0.2.10", "/");

    expect(vpnCalls).toBe(0);
    expect(database.visits[0]?.lookup_status).toBe("checked");
    expect(JSON.parse(database.visits[0]?.network || "null")).toEqual({ name: "Cached ISP" });
  });

  test("stores a bounded user-agent value", async () => {
    vpnApiKey = undefined;
    const userAgent = "Browser ".repeat(100);

    await ipSecurity.recordIpVisit("192.0.2.14", "/", userAgent);

    expect(database.visits[0]?.user_agent).toBe(userAgent.slice(0, 512));
  });

  test("groups paths by IP in visit order and uses the latest visit details", async () => {
    const ip = "192.0.2.11";
    const now = Date.now();
    database.visits.push(
      {
        id: 1,
        ip,
        path: "/",
        visited_at: now - 120_000,
        user_agent: "Old browser",
        lookup_status: "unavailable",
        security: null,
        location: null,
        network: null,
      },
      {
        id: 2,
        ip,
        path: "/admin",
        visited_at: now - 60_000,
        user_agent: "Admin browser",
        lookup_status: "checked",
        security: JSON.stringify({ vpn: false, proxy: false, tor: false, relay: false }),
        location: JSON.stringify({ city: "Yogyakarta" }),
        network: null,
      },
      {
        id: 3,
        ip,
        path: "/",
        visited_at: now,
        user_agent: "Latest browser",
        lookup_status: "checked",
        security: JSON.stringify({ vpn: false, proxy: false, tor: false, relay: false }),
        location: JSON.stringify({ city: "Yogyakarta" }),
        network: null,
      }
    );

    const visits = await ipSecurity.getRecentIpVisits();
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({
      id: 3,
      ip,
      paths: ["/", "/admin"],
      userAgent: "Latest browser",
      visitedAt: now,
      lookupStatus: "checked",
      location: { city: "Yogyakarta" },
    });
  });

  test("reading visitor logs does not prune expired records", async () => {
    const expiredVisit: VisitRow = {
      id: 1,
      ip: "192.0.2.12",
      path: "/old",
      visited_at: Date.now() - 31 * 24 * 60 * 60 * 1000,
      user_agent: null,
      lookup_status: "unavailable",
      security: null,
      location: null,
      network: null,
    };
    database.visits.push(expiredVisit);

    expect(await ipSecurity.getRecentIpVisits()).toEqual([]);
    expect(database.visits).toEqual([expiredVisit]);
  });

  test("does not cache an unavailable result when another isolate owns the lookup", async () => {
    const ip = "192.0.2.13";
    const today = new Date().toISOString().slice(0, 10);
    database.lookupReservations.add(`${today}|${ip}`);

    await ipSecurity.recordIpVisit(ip, "/");

    expect(vpnCalls).toBe(0);
    expect(database.cache.has(ip)).toBe(false);
    expect(database.visits[0]?.lookup_status).toBe("unavailable");
  });

  test("limits duplicate log entries and total daily writes", async () => {
    vpnApiKey = undefined;
    await ipSecurity.recordIpVisit("192.0.2.20", "/");
    await ipSecurity.recordIpVisit("192.0.2.20", "/");
    expect(database.visits).toHaveLength(1);

    for (let index = 0; index < 1000; index++) {
      const ip = `198.51.${Math.floor(index / 254)}.${(index % 254) + 1}`;
      await ipSecurity.recordIpVisit(ip, `/page-${index}`);
    }
    expect(database.visits).toHaveLength(1000);
  });

  test("reserves no more than 800 VPNAPI lookups per UTC day", async () => {
    for (let index = 0; index < 801; index++) {
      const ip = `203.0.${Math.floor(index / 254)}.${(index % 254) + 1}`;
      await ipSecurity.recordIpVisit(ip, `/page-${index}`);
    }

    expect(vpnCalls).toBe(800);
    expect(database.lookupReservations.size).toBe(800);
    expect(database.visits[800]?.lookup_status).toBe("unavailable");
  });

  test("checks and paginates exact IP bans", async () => {
    for (let index = 0; index < 30; index++) {
      const ip = `192.0.2.${index + 1}`;
      database.bans.set(ip, {
        ip,
        reason: "",
        created_at: index,
        created_by: "admin",
      });
    }

    expect(await ipSecurity.isIpBanned("192.0.2.1")).toBe(true);
    expect(await ipSecurity.isIpBanned("192.0.2.99")).toBe(false);
    const firstPage = await ipSecurity.getIpBans(1);
    const secondPage = await ipSecurity.getIpBans(2);
    expect(firstPage.bans).toHaveLength(25);
    expect(firstPage.total).toBe(30);
    expect(firstPage.totalPages).toBe(2);
    expect(secondPage.bans).toHaveLength(5);
  });
});

describe("site-wide IP ban hook", () => {
  test("does not require production access checks in local development", async () => {
    Reflect.set(process.env, "NODE_ENV", "development");
    const response = await runSiteHandle("/", "198.51.100.15", false);

    expect(response.status).toBe(200);
  });

  test("blocks banned visitors and allows unbanned visitors", async () => {
    database.bans.set("198.51.100.10", {
      ip: "198.51.100.10",
      reason: "abuse",
      created_at: Date.now(),
      created_by: "admin",
    });

    const blocked = await runSiteHandle("/", "198.51.100.10");
    const allowed = await runSiteHandle("/", "198.51.100.11");
    expect(blocked.status).toBe(403);
    expect(allowed.status).toBe(200);
  });

  test("returns a safe 503 when D1 ban lookup fails", async () => {
    database.failBanLookup = true;
    const response = await runSiteHandle("/", "198.51.100.12");

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("retry-after")).toBe("30");
  });

  test("keeps static assets and admin recovery routes reachable", async () => {
    database.failBanLookup = true;
    const paths = [
      "/_app/immutable/app.js",
      "/admin",
      "/api/auth/login",
    ];

    for (const path of paths) {
      const response = await runSiteHandle(path, "198.51.100.13");
      expect(response.status).toBe(200);
    }

    database.failBanLookup = false;
    const privateMedia = await runSiteHandle("/api/media/private.jpg", "198.51.100.14", false);
    expect(privateMedia.status).toBe(403);

    const storageApi = await runSiteHandle("/api/storage/r2/misc/file.txt", "198.51.100.15", false);
    expect(storageApi.status).toBe(200);
    database.bans.set("198.51.100.16", {
      ip: "198.51.100.16",
      reason: "abuse",
      created_at: Date.now(),
      created_by: "admin",
    });
    const bannedStorageApi = await runSiteHandle("/api/storage/r2/misc/file.txt", "198.51.100.16", false);
    expect(bannedStorageApi.status).toBe(403);
  });
});
