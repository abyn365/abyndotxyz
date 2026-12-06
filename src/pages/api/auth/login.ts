import type { NextApiRequest, NextApiResponse } from "next";
import { getSecret } from "../../../lib/secrets";
import { createAdminSession, verifyCsrfRequest } from "../../../lib/auth";
import { kv } from "../../../lib/kv";
import { isSupportedPasswordHash, verifyPassword } from "../../../lib/password";
import {
  LOGIN_ATTEMPT_WINDOW_SECONDS,
  MAX_LOGIN_ATTEMPTS,
  retryAfterSeconds,
} from "../../../lib/login-throttle";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // 1. Verify CSRF Token
  const isCsrfValid = await verifyCsrfRequest(req);
  if (!isCsrfValid) {
    return res.status(403).json({ success: false, error: "Security validation (CSRF) failed. Please refresh." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { username, password, token } = body;

  if (typeof username !== "string" || !username || typeof password !== "string" || !password) {
    return res.status(400).json({ success: false, error: "Username and password are required" });
  }

  const rawIp =
    (req.headers["cf-connecting-ip"] as string) ||
    (req.headers["x-forwarded-for"] as string) ||
    (req.headers["x-real-ip"] as string) ||
    req.socket?.remoteAddress ||
    "Unknown IP";
  const ip = rawIp.split(",")[0].trim();
  const failKey = `failed_login_attempts:admin:${ip}`;
  let loginAttempts: { value: number; expiresAt: number };
  try {
    loginAttempts = await kv.increment(failKey, LOGIN_ATTEMPT_WINDOW_SECONDS);
  } catch (error) {
    console.error("Could not check admin login rate limit:", error);
    return res.status(503).json({ success: false, error: "Login is temporarily unavailable" });
  }
  if (loginAttempts.value > MAX_LOGIN_ATTEMPTS) {
    res.setHeader("Retry-After", String(retryAfterSeconds(loginAttempts.expiresAt)));
    return res.status(429).json({
      success: false,
      error: "Too many login attempts. Try again after the retry period.",
    });
  }

  const handleLoginFailure = async () => {
    if (loginAttempts.value === 4) {
      try {
        const { sendDiscordWebhook } = await import("../../../lib/discord");
        await sendDiscordWebhook({
          title: "⚠️ Security Alert: Failed Admin Login",
          color: 16711680, // #FF0000
          description: "More than 3 failed login attempts detected for the Admin Panel.",
          fields: [
            { name: "Attempted Username", value: username, inline: true },
            { name: "IP Address", value: ip, inline: true },
            { name: "Total Failures (1hr)", value: String(loginAttempts.value), inline: true }
          ]
        });
      } catch (whErr) {
        console.error("Failed to send admin login failure webhook:", whErr);
      }
    }
  };

  const adminUsername = await getSecret("ADMIN_USERNAME");
  const adminPasswordHash = await getSecret("ADMIN_PASSWORD_HASH");
  const turnstileSecret = await getSecret("TURNSTILE_SECRET_KEY");
  if (
    !adminUsername ||
    !adminPasswordHash ||
    !isSupportedPasswordHash(adminPasswordHash) ||
    !turnstileSecret
  ) {
    console.error("Admin login is unavailable because required credentials are not configured.");
    return res.status(503).json({ success: false, error: "Admin login is not configured" });
  }

  // Verify Cloudflare Turnstile Token to prevent brute-forcing.
  try {
    const verifyRes = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `secret=${encodeURIComponent(turnstileSecret)}&response=${encodeURIComponent(token || "")}`,
      }
    );
    const verifyData = await verifyRes.json();
    if (!verifyData.success) {
      return res.status(400).json({ success: false, error: "Security verification (Turnstile) failed. Please try again." });
    }
  } catch (err) {
    console.error("Turnstile verification error:", err);
    return res.status(500).json({ success: false, error: "Failed to verify security token. Please try again later." });
  }

  try {
    if (username !== adminUsername) {
      await handleLoginFailure();
      return res.status(401).json({ success: false, error: "Invalid username or password" });
    }

    const isValid = await verifyPassword(password, adminPasswordHash);
    if (!isValid) {
      await handleLoginFailure();
      return res.status(401).json({ success: false, error: "Invalid username or password" });
    }

    // 4. Create Session & Cookie
    await createAdminSession(res, username);
    await kv.del(failKey);
    return res.status(200).json({ success: true, message: "Logged in successfully" });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ success: false, error: "Internal server error during authentication" });
  }
}
