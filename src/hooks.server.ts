import type { Handle } from "@sveltejs/kit/hooks";
import { normalizeIp, isIpBanned } from "#lib/ip-security";
import { hasSiteAccess } from "#lib/site-access";

const recentDecisions = new Map<string, { banned: boolean; expiresAt: number }>();

const redirects: Record<string, string> = {
  "/instagram": "https://instagram.com/abyb.1",
  "/roblox": "https://www.roblox.com/users/1942444477/profile",
  "/tiktok": "https://www.tiktok.com/@abyb.1",
  "/github": "https://github.com/abyn365",
  "/discord": "http://discord.com/users/abynb",
  "/pinterest": "https://pinterest.com/abyn6/",
};

function isBypassedPath(path: string): boolean {
  return (
    path.startsWith("/_app/") ||
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path.startsWith("/api/admin/") ||
    path.startsWith("/api/auth/") ||
    path === "/api/site-access" ||
    path === "/api/health"
  );
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

function turnstileGate(siteKey: string | undefined): Response {
  const script = siteKey
    ? `<script>
        window.turnstileOnLoad = () => {
          window.turnstile.render("#challenge", {
            sitekey: ${JSON.stringify(siteKey).replace(/</g, "\\\\u003c")},
            action: "site_access",
            callback: async (token) => {
              const status = document.getElementById("status");
              status.textContent = "Checking…";
              try {
                const response = await fetch("/api/site-access", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ token })
                });
                if (!response.ok) throw new Error("Verification failed. Please try again.");
                location.replace(location.href);
              } catch (error) {
                status.textContent = error instanceof Error ? error.message : "Verification failed. Please try again.";
                window.turnstile.reset();
              }
            },
            "error-callback": () => {
              document.getElementById("status").textContent = "Security check failed. Refresh and try again.";
            },
            "expired-callback": () => {
              document.getElementById("status").textContent = "Security check expired. Please verify again.";
            }
          });
        };
      </script>
      <script async defer src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=turnstileOnLoad"></script>`
    : `<p role="alert">Security verification is not configured.</p>`;
  const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow"><title>Verify access</title>
    <style>
      *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101010;color:#eee;font:14px/1.6 system-ui,sans-serif}
      main{width:min(100% - 40px,380px);padding:30px 0;border-top:1px solid #373737;border-bottom:1px solid #373737}
      h1{margin:0 0 8px;font-size:21px;font-weight:550;letter-spacing:-.03em}p{color:#aaa}#challenge{min-height:65px;margin:20px 0}
    </style></head><body><main><h1>One quick check</h1><p>Verify to continue to the site.</p><div id="challenge">${script}</div><p id="status" role="status">${siteKey ? "Loading security check…" : escapeHtml("Please contact the site owner.")}</p></main></body></html>`;
  return new Response(html, {
    status: siteKey ? 200 : 503,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function denied(status: number, message: string, retryAfter?: string): Response {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (retryAfter) headers.set("Retry-After", retryAfter);
  return new Response(message, { status, headers });
}

export const handle: Handle = async ({ event, resolve }) => {
  const redirect = redirects[event.url.pathname];
  if (redirect) return Response.redirect(redirect, 308);
  if (process.env.NODE_ENV === "development") return resolve(event);

  const path = event.url.pathname;
  if (isBypassedPath(path)) return resolve(event);

  let requestIp = event.request.headers.get("cf-connecting-ip") || "";
  if (!requestIp) {
    try {
      requestIp = event.getClientAddress();
    } catch (error) {
      console.error("[IP security] Could not resolve the request address:", error);
    }
  }
  const ip = normalizeIp(requestIp);
  if (ip) {
    const cached = recentDecisions.get(ip);
    if (cached && cached.expiresAt > Date.now()) {
      if (cached.banned) return denied(403, "Access denied.");
    } else {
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
    }
  }

  const hasAccess = await hasSiteAccess(
    event.cookies.get("site_access"),
    process.env.JWT_SECRET
  );
  if (!hasAccess) {
    if (path.startsWith("/api/storage/")) return resolve(event);
    if (path.startsWith("/api/")) {
      return new Response(
        JSON.stringify({ success: false, error: "Verify access before using the site." }),
        {
          status: 403,
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "application/json; charset=utf-8",
          },
        }
      );
    }
    return turnstileGate(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  }

  return resolve(event);
};
