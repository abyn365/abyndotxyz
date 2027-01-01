import type { Handle } from "@sveltejs/kit/hooks";
import { normalizeIp, isIpBanned } from "#lib/ip-security";

const recentDecisions = new Map<string, { banned: boolean; expiresAt: number }>();
const staticAsset =
  /\.(?:avif|gif|ico|jpe?g|js|css|map|json|txt|xml|webmanifest|pdf|png|svg|webp|woff2?|ttf|otf|eot|wasm|mp4|webm|mp3|wav|zip)$/i;

const redirects: Record<string, string> = {
  "/instagram": "https://instagram.com/abyb.1",
  "/roblox": "https://www.roblox.com/users/1942444477/profile",
  "/tiktok": "https://www.tiktok.com/@abyb.1",
  "/github": "https://github.com/abyn365",
  "/spotify": "https://spotify.link/XuGGbL7o8Zb",
  "/discord": "http://discord.com/users/abynb",
  "/pinterest": "https://pinterest.com/abyn6/",
};

function isBypassedPath(path: string): boolean {
  return (
    path.startsWith("/_app/") ||
    staticAsset.test(path) ||
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path.startsWith("/api/admin/") ||
    path.startsWith("/api/auth/")
  );
}

function denied(status: number, message: string, retryAfter?: string): Response {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (retryAfter) headers.set("Retry-After", retryAfter);
  return new Response(message, { status, headers });
}

export const handle: Handle = async ({ event, resolve }) => {
  const redirect = redirects[event.url.pathname];
  if (redirect) return Response.redirect(redirect, 308);
  if (event.url.pathname === "/music") {
    return Response.redirect(new URL("/#now-playing", event.url), 307);
  }

  const path = event.url.pathname;
  if (isBypassedPath(path)) return resolve(event);

  const ip = normalizeIp(event.request.headers.get("cf-connecting-ip") || "");
  if (!ip) return resolve(event);

  const cached = recentDecisions.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.banned ? denied(403, "Access denied.") : resolve(event);
  }

  try {
    const banned = await isIpBanned(ip);
    recentDecisions.set(ip, { banned, expiresAt: Date.now() + 10_000 });
    if (recentDecisions.size > 1000) {
      for (const [cachedIp, decision] of recentDecisions) {
        if (decision.expiresAt <= Date.now()) recentDecisions.delete(cachedIp);
      }
      if (recentDecisions.size > 1000) {
        const oldestIp = recentDecisions.keys().next().value;
        if (oldestIp) recentDecisions.delete(oldestIp);
      }
    }
    if (banned) return denied(403, "Access denied.");
  } catch (error) {
    console.error("[IP security] Could not check site-wide IP ban:", error);
    return denied(503, "Security checks are temporarily unavailable.", "30");
  }

  return resolve(event);
};
