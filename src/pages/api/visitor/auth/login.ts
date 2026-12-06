import type { NextApiRequest, NextApiResponse } from "next";
import { kv } from "../../../../lib/kv";
import { createVisitorSession, verifyCsrfRequest } from "../../../../lib/auth";
import { verifyPassword } from "../../../../lib/password";
import { getSecret } from "../../../../lib/secrets";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // 1. Verify CSRF Token
  const isCsrfValid = await verifyCsrfRequest(req);
  if (!isCsrfValid) {
    return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
  }

  const { username, password, token } = req.body;

  if (!username || !password) {
    return res.status(400).json({ success: false, error: "Username and password are required" });
  }

  const rawIp =
    (req.headers["cf-connecting-ip"] as string) ||
    (req.headers["x-forwarded-for"] as string) ||
    (req.headers["x-real-ip"] as string) ||
    req.socket?.remoteAddress ||
    "Unknown IP";
  const ip = rawIp.split(",")[0].trim();

  const turnstileSecret = await getSecret("TURNSTILE_SECRET_KEY");
  if (!turnstileSecret) {
    console.error("Visitor login is unavailable because Turnstile is not configured.");
    return res.status(503).json({ success: false, error: "Visitor login is not configured" });
  }

  // Verify Cloudflare Turnstile Token.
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

  const cleanUsername = username.trim().toLowerCase();

  const handleLoginFailure = async () => {
    const failKey = `failed_login_attempts:visitor:${cleanUsername}:${ip}`;
    const currentAttempts = (await kv.get<number>(failKey)) || 0;
    const newAttempts = currentAttempts + 1;
    await kv.set(failKey, newAttempts, { ex: 3600 }); // Expire in 1 hour

    if (newAttempts > 3) {
      try {
        const { sendDiscordWebhook } = await import("../../../../lib/discord");
        await sendDiscordWebhook({
          title: "⚠️ Security Alert: Failed Visitor Login",
          color: 16711680, // #FF0000
          description: `More than 3 failed login attempts detected for visitor account.`,
          fields: [
            { name: "Target Username", value: cleanUsername, inline: true },
            { name: "IP Address", value: ip, inline: true },
            { name: "Total Failures (1hr)", value: String(newAttempts), inline: true }
          ]
        });
      } catch (whErr) {
        console.error("Failed to send visitor login failure webhook:", whErr);
      }
    }
  };

  try {
    // 2. Retrieve user
    const user = await kv.get<{ username: string; hash: string }>(`visitor:user:${cleanUsername}`);
    if (!user) {
      await handleLoginFailure();
      return res.status(401).json({ success: false, error: "Invalid username or password" });
    }

    // 3. Verify password
    const isValid = await verifyPassword(password, user.hash);

    if (!isValid) {
      await handleLoginFailure();
      return res.status(401).json({ success: false, error: "Invalid username or password" });
    }

    // 4. Create Session
    await createVisitorSession(res, cleanUsername);
    await kv.del(`failed_login_attempts:visitor:${cleanUsername}:${ip}`);
    return res.status(200).json({ success: true, user: { username: cleanUsername } });
  } catch (error) {
    console.error("Visitor login error:", error);
    return res.status(500).json({ success: false, error: "Internal server error during login" });
  }
}
