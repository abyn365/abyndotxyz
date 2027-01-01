const ACCESS_COOKIE = "site_access";
const ACCESS_LIFETIME_SECONDS = 8 * 60 * 60;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(expiry: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(expiry)
  );
  return toBase64Url(new Uint8Array(signature));
}

export async function createSiteAccessToken(
  secret: string,
  now = Date.now()
): Promise<string> {
  const expiry = String(now + ACCESS_LIFETIME_SECONDS * 1000);
  return `${expiry}.${await sign(expiry, secret)}`;
}

export async function hasSiteAccess(
  token: string | undefined,
  secret: string | undefined,
  now = Date.now()
): Promise<boolean> {
  if (!token || !secret) return false;
  const [expiry, signature, extra] = token.split(".");
  if (!expiry || !signature || extra !== undefined || !/^\d+$/.test(expiry)) {
    return false;
  }
  if (Number(expiry) <= now) return false;

  const expected = await sign(expiry, secret);
  if (signature.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= signature.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

export const siteAccessCookie = ACCESS_COOKIE;
export const siteAccessLifetimeSeconds = ACCESS_LIFETIME_SECONDS;
