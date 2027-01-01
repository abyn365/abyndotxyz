import { json, type RequestHandler } from "@sveltejs/kit";
import {
  createSiteAccessToken,
  siteAccessCookie,
  siteAccessLifetimeSeconds,
} from "#lib/site-access";

type TurnstileVerification = {
  success: boolean;
  hostname?: string;
  action?: string;
};

export const POST: RequestHandler = async ({ request, url, cookies }) => {
  if (request.headers.get("origin") !== url.origin) {
    return json({ success: false, error: "Invalid request origin." }, { status: 403 });
  }

  let token: unknown;
  try {
    const body: unknown = await request.json();
    token =
      typeof body === "object" && body !== null && "token" in body
        ? body.token
        : undefined;
  } catch {
    return json({ success: false, error: "A verification token is required." }, { status: 400 });
  }
  if (typeof token !== "string" || !token || token.length > 4096) {
    return json({ success: false, error: "A valid verification token is required." }, { status: 400 });
  }

  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  const signingSecret = process.env.JWT_SECRET;
  if (!turnstileSecret || !signingSecret) {
    console.error("[Turnstile] Site gate secrets are not configured.");
    return json({ success: false, error: "Security verification is unavailable." }, { status: 503 });
  }

  try {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: turnstileSecret,
          response: token,
        }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!response.ok) {
      throw new Error(`Turnstile siteverify returned HTTP ${response.status}`);
    }
    const result = (await response.json()) as TurnstileVerification;
    if (
      !result.success ||
      result.action !== "site_access" ||
      result.hostname !== url.hostname
    ) {
      return json({ success: false, error: "Security verification failed." }, { status: 400 });
    }
  } catch (error) {
    console.error("[Turnstile] Site gate verification failed:", error);
    return json({ success: false, error: "Security verification is temporarily unavailable." }, { status: 502 });
  }

  cookies.set(
    siteAccessCookie,
    await createSiteAccessToken(signingSecret),
    {
      path: "/",
      httpOnly: true,
      secure: url.protocol === "https:",
      sameSite: "lax",
      maxAge: siteAccessLifetimeSeconds,
    }
  );
  return json({ success: true });
};
