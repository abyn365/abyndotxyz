import { timingSafeEqual } from "node:crypto";

export function isStorageApiAuthorized(
  authorization: string | null,
  secret: string | undefined,
): boolean {
  const token = authorization?.match(/^Bearer ([A-Za-z0-9_-]{32,256})$/)?.[1];
  if (!token || !secret) return false;
  const supplied = Buffer.from(token);
  const expected = Buffer.from(secret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function isStorageObjectKey(key: string): boolean {
  const parts = key.split("/");
  return key.length <= 1024 &&
    parts[0] === "misc" &&
    parts.length > 1 &&
    parts.every((part) => part && part !== "." && part !== ".." && !part.includes("\\") && !part.includes("\0"));
}

export function getAllowedStorageOrigin(
  origin: string | null,
  allowedOrigins: string | undefined,
): string | null {
  if (!origin || origin === "null" || !allowedOrigins) return null;
  const allowed = allowedOrigins.split(",").map((value) => value.trim());
  if (!allowed.includes(origin)) return null;

  try {
    const parsed = new URL(origin);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.origin === origin
      ? origin
      : null;
  } catch {
    return null;
  }
}
