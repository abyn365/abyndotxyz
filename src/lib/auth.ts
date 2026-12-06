import type { NextApiRequest, NextApiResponse } from "next";
import { kv } from "./kv";
import { getSecret } from "./secrets";

// Cookie configuration helper
const serializeCookie = (name: string, value: string, maxAge: number) => {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; ${
    process.env.NODE_ENV === "production" ? "Secure;" : ""
  }`;
};

// Parse cookies manually from request headers
export function parseCookies(req: NextApiRequest): Record<string, string> {
  if (req.cookies && Object.keys(req.cookies).length > 0) {
    return req.cookies as Record<string, string>;
  }
  const list: Record<string, string> = {};
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return list;

  cookieHeader.split(";").forEach((cookie) => {
    const parts = cookie.split("=");
    list[parts.shift()!.trim()] = decodeURI(parts.join("="));
  });

  return list;
}

// Share the first load so concurrent requests cannot create different fallback secrets.
export function createCsrfSecretLoader(
  getConfiguredSecret: () => Promise<string | null>,
  getOrCreateFallbackSecret: () => Promise<string>
): () => Promise<string> {
  let secretPromise: Promise<string> | null = null;
  return () => {
    if (!secretPromise) {
      const loading = (async () => {
        const secret = await getConfiguredSecret();
        if (secret) return secret;
        return getOrCreateFallbackSecret();
      })();

      secretPromise = loading.catch((error) => {
        secretPromise = null;
        throw error;
      });
    }
    return secretPromise;
  };
}

const getCsrfSecret = createCsrfSecretLoader(
  () => getSecret("JWT_SECRET"),
  () =>
    kv.getOrSet(
      "auth:csrf_secret",
      () => `${crypto.randomUUID()}${crypto.randomUUID()}`
    )
);

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   ADMIN AUTHENTICATION (Dashboard)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export interface AdminSession {
  username: string;
  isAdmin: boolean;
  createdAt: number;
}

export async function createAdminSession(res: NextApiResponse, username: string): Promise<string> {
  const sessionId = crypto.randomUUID();
  const sessionData: AdminSession = {
    username,
    isAdmin: true,
    createdAt: Date.now(),
  };

  // Store in SQLite for 1 day
  const maxAge = 60 * 60 * 24; // 24 hours
  await kv.set(`session:admin:${sessionId}`, sessionData, { ex: maxAge });

  // Set Cookie
  res.setHeader("Set-Cookie", serializeCookie("admin_session", sessionId, maxAge));
  return sessionId;
}

export async function getAdminSession(req: NextApiRequest): Promise<AdminSession | null> {
  const cookies = parseCookies(req);
  const sessionId = cookies["admin_session"];
  if (!sessionId) return null;

  return await kv.get<AdminSession>(`session:admin:${sessionId}`);
}

export async function destroyAdminSession(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  const cookies = parseCookies(req);
  const sessionId = cookies["admin_session"];
  if (sessionId) {
    await kv.del(`session:admin:${sessionId}`);
  }
  res.setHeader("Set-Cookie", serializeCookie("admin_session", "", -1));
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   VISITOR AUTHENTICATION (Likes/Comments)
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

export interface VisitorSession {
  username: string;
  accountId?: string;
  isVisitor: boolean;
  createdAt: number;
}

export async function getVisitorAccountId(username: string): Promise<string | null> {
  const key = `visitor:user:${username}`;
  const user = await kv.get<{ accountId?: string }>(key);
  if (!user) return null;
  if (typeof user.accountId === "string" && user.accountId) return user.accountId;

  const updatedUser = await kv.update<{ accountId?: string } | null>(
    key,
    (current) => current && (current.accountId ? current : { ...current, accountId: crypto.randomUUID() }),
    null
  );
  return updatedUser?.accountId || null;
}

export async function createVisitorSession(
  res: NextApiResponse,
  username: string,
  accountId: string
): Promise<string> {
  const sessionId = crypto.randomUUID();
  const sessionData: VisitorSession = {
    username,
    accountId,
    isVisitor: true,
    createdAt: Date.now(),
  };

  // Store in SQLite for 30 days
  const maxAge = 60 * 60 * 24 * 30; // 30 days
  await kv.set(`session:visitor:${sessionId}`, sessionData, { ex: maxAge });

  // Set Cookie
  res.setHeader("Set-Cookie", serializeCookie("visitor_session", sessionId, maxAge));
  return sessionId;
}

export async function getVisitorSession(req: NextApiRequest): Promise<VisitorSession | null> {
  const cookies = parseCookies(req);
  
  // 1. Check visitor session
  const sessionId = cookies["visitor_session"];
  if (sessionId) {
    const session = await kv.get<VisitorSession>(`session:visitor:${sessionId}`);
    if (session) {
      if (session.accountId) return session;
      const accountId = await getVisitorAccountId(session.username);
      return accountId ? { ...session, accountId } : session;
    }
  }

  // 2. Fallback to admin session so admin can act as a visitor too
  const adminSessionId = cookies["admin_session"];
  if (adminSessionId) {
    const adminSession = await kv.get<AdminSession>(`session:admin:${adminSessionId}`);
    if (adminSession) {
      return {
        username: adminSession.username,
        isVisitor: true,
        createdAt: adminSession.createdAt,
      };
    }
  }

  return null;
}

export async function destroyVisitorSession(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  const cookies = parseCookies(req);
  const sessionId = cookies["visitor_session"];
  if (sessionId) {
    await kv.del(`session:visitor:${sessionId}`);
  }
  res.setHeader("Set-Cookie", serializeCookie("visitor_session", "", -1));
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   CSRF PROTECTION
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

const csrfEncoder = new TextEncoder();

function encodeBase64Url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer as ArrayBuffer;
}

async function getCsrfKey(): Promise<CryptoKey> {
  const secret = await getCsrfSecret();
  return crypto.subtle.importKey(
    "raw",
    csrfEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function generateCsrfToken(_req: NextApiRequest): Promise<string> {
  const secret = await getCsrfSecret();
  const issuedAt = Date.now();
  const nonce = crypto.randomUUID();
  const payload = `${issuedAt}:${nonce}`;
  const key = await crypto.subtle.importKey(
    "raw",
    csrfEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, csrfEncoder.encode(payload));
  return encodeBase64Url(csrfEncoder.encode(`${payload}:${encodeBase64Url(new Uint8Array(signature))}`));
}

export async function verifyCsrfRequest(req: NextApiRequest): Promise<boolean> {
  // Safe methods do not require CSRF protection
  if (["GET", "HEAD", "OPTIONS"].includes(req.method || "")) {
    return true;
  }

  const token = req.headers["x-csrf-token"] as string;
  if (!token || token.length > 512) return false;

  try {
    const [issuedAtRaw, nonce, signatureRaw, extra] = new TextDecoder()
      .decode(decodeBase64Url(token))
      .split(":");
    const issuedAt = Number(issuedAtRaw);
    if (
      extra !== undefined ||
      !Number.isSafeInteger(issuedAt) ||
      !nonce ||
      !signatureRaw ||
      issuedAt > Date.now() + 60_000 ||
      Date.now() - issuedAt >= 24 * 60 * 60 * 1000
    ) return false;

    return crypto.subtle.verify(
      "HMAC",
      await getCsrfKey(),
      decodeBase64Url(signatureRaw),
      csrfEncoder.encode(`${issuedAtRaw}:${nonce}`)
    );
  } catch {
    return false;
  }
}
