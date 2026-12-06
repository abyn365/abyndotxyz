import { NextResponse, type NextRequest } from "next/server";
import { normalizeIp, isIpBanned } from "./lib/ip-security";

const recentDecisions = new Map<string, { banned: boolean; expiresAt: number }>();

const STATIC_ASSET =
  /\.(?:avif|gif|ico|jpe?g|js|css|map|json|txt|xml|webmanifest|pdf|png|svg|webp|woff2?|ttf|otf|eot|wasm|mp4|webm|mp3|wav|zip)$/i;

function isBypassedPath(path: string): boolean {
  return (
    path.startsWith("/_next/static/") ||
    path.startsWith("/_next/image") ||
    STATIC_ASSET.test(path) ||
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path.startsWith("/api/admin/") ||
    path.startsWith("/api/auth/")
  );
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (isBypassedPath(path)) return NextResponse.next();

  const ip = normalizeIp(request.headers.get("cf-connecting-ip") || "");
  if (!ip) return NextResponse.next();

  const cached = recentDecisions.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    if (cached.banned) return blockedResponse();
    return NextResponse.next();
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
    if (banned) return blockedResponse();
  } catch (error) {
    console.error("[IP security] Could not check site-wide IP ban:", error);
    return new NextResponse("Security checks are temporarily unavailable.", {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": "30",
      },
    });
  }

  return NextResponse.next();
}

function blockedResponse() {
  return new NextResponse("Access denied.", {
    status: 403,
    headers: { "Cache-Control": "no-store" },
  });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:avif|gif|ico|jpe?g|js|css|map|json|txt|xml|webmanifest|pdf|png|svg|webp|woff2?|ttf|otf|eot|wasm|mp4|webm|mp3|wav|zip)$).*)",
  ],
};
