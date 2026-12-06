import type { NextApiRequest, NextApiResponse } from "next";
import { kv } from "../../../../lib/kv";
import { createVisitorSession, verifyCsrfRequest } from "../../../../lib/auth";
import { hashPassword } from "../../../../lib/password";
import {
  LOGIN_ATTEMPT_WINDOW_SECONDS,
  MAX_LOGIN_ATTEMPTS,
  retryAfterSeconds,
} from "../../../../lib/login-throttle";
import { getSecret } from "../../../../lib/secrets";
import { normalizeIp } from "../../../../lib/ip-security";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // 1. Verify CSRF Token
  const isCsrfValid = await verifyCsrfRequest(req);
  if (!isCsrfValid) {
    return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { username, password, token } = body;

  if (typeof username !== "string" || !username || typeof password !== "string" || !password) {
    return res.status(400).json({ success: false, error: "Username and password are required" });
  }

  // Sanitize and validate username
  const cleanUsername = username.trim().toLowerCase();
  if (cleanUsername.length < 3 || cleanUsername.length > 25) {
    return res.status(400).json({ success: false, error: "Username must be between 3 and 25 characters" });
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(cleanUsername)) {
    return res.status(400).json({ success: false, error: "Username can only contain alphanumeric characters, underscores, and hyphens" });
  }

  if (password.length < 6 || password.length > 128) {
    return res.status(400).json({ success: false, error: "Password must be between 6 and 128 characters long" });
  }

  const rawIp =
    (typeof req.headers["cf-connecting-ip"] === "string" && req.headers["cf-connecting-ip"]) ||
    req.socket?.remoteAddress ||
    "";
  const ip = normalizeIp(rawIp) || "unknown";
  let attempts: { value: number; expiresAt: number };
  try {
    attempts = await kv.increment(
      `visitor_registration_attempts:${ip}`,
      LOGIN_ATTEMPT_WINDOW_SECONDS
    );
  } catch (error) {
    console.error("Could not check visitor registration rate limit:", error);
    return res.status(503).json({ success: false, error: "Registration is temporarily unavailable" });
  }
  if (attempts.value > MAX_LOGIN_ATTEMPTS) {
    res.setHeader("Retry-After", String(retryAfterSeconds(attempts.expiresAt)));
    return res.status(429).json({
      success: false,
      error: "Too many registration attempts. Try again after the retry period.",
    });
  }

  const turnstileSecret = await getSecret("TURNSTILE_SECRET_KEY");
  if (!turnstileSecret) {
    console.error("Visitor registration is unavailable because Turnstile is not configured.");
    return res.status(503).json({ success: false, error: "Visitor registration is not configured" });
  }

  if (typeof token !== "string" || !token) {
    return res.status(400).json({ success: false, error: "Security verification failed. Please try again." });
  }

  try {
    const verifyRes = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `secret=${encodeURIComponent(turnstileSecret)}&response=${encodeURIComponent(token)}`,
      }
    );
    const verifyData: unknown = await verifyRes.json();
    if (
      !verifyRes.ok ||
      typeof verifyData !== "object" ||
      verifyData === null ||
      !("success" in verifyData) ||
      verifyData.success !== true
    ) {
      return res.status(400).json({
        success: false,
        error: "Security verification failed. Please try again.",
      });
    }
  } catch (error) {
    console.error("Visitor registration Turnstile verification failed:", error);
    return res.status(503).json({
      success: false,
      error: "Security verification is temporarily unavailable.",
    });
  }

  try {
    // 1.5 Validate against moderation blocklists
    const blockedUsernames = (await kv.get<string[]>("admin:blocked_usernames")) || [
      "admin",
      "administrator",
      "moderator",
      "owner",
      "staff",
      "support",
      "system"
    ];
    const blockedWords = (await kv.get<string[]>("admin:blocked_words")) || [];

    const isBlockedName = blockedUsernames.includes(cleanUsername);
    const containsBlockedWord = blockedWords.some((word) => cleanUsername.includes(word));

    if (isBlockedName || containsBlockedWord) {
      return res.status(400).json({ success: false, error: "This username is reserved or contains blocked terms." });
    }
    const userKey = `visitor:user:${cleanUsername}`;
    const userExists = await kv.get<{ username: string; hash: string }>(userKey);
    if (userExists) {
      return res.status(400).json({ success: false, error: "Username is already taken" });
    }

    // 3. Hash password using the platform's Web Crypto implementation.
    const passwordHash = await hashPassword(password);

    // Atomically claim the username so concurrent registrations cannot overwrite it.
    const accountId = crypto.randomUUID();
    const user = await kv.getOrSet(userKey, () => ({
      username: cleanUsername,
      hash: passwordHash,
      accountId,
      createdAt: Date.now(),
    }));
    if (user.accountId !== accountId) {
      return res.status(400).json({ success: false, error: "Username is already taken" });
    }

    // 5. Establish Session
    await createVisitorSession(res, cleanUsername, accountId);

    // Send Discord Webhook notification
    try {
      const { sendDiscordWebhook } = await import("../../../../lib/discord");
      await sendDiscordWebhook({
        title: "👤 New User Registered",
        color: 3242182, // #3178C6
        description: `A new visitor account **${cleanUsername}** has successfully registered.`,
        fields: [
          { name: "Username", value: cleanUsername, inline: true },
          { name: "Registered At", value: new Date().toLocaleString(), inline: true }
        ]
      });
    } catch (whErr) {
      console.error("Failed to send registration webhook:", whErr);
    }

    return res.status(200).json({ success: true, user: { username: cleanUsername } });
  } catch (error) {
    console.error("Visitor registration error:", error);
    return res.status(500).json({ success: false, error: "Failed to create visitor account" });
  }
}
