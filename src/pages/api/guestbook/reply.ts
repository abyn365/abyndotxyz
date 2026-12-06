import type { NextApiRequest, NextApiResponse } from "next";
import { kv } from "../../../lib/kv";
import { getVisitorSession, verifyCsrfRequest } from "../../../lib/auth";
import { getSecret } from "../../../lib/secrets";
import { matchesAdminUsername } from "../../../lib/identity";

interface GuestbookReply {
  id: string;
  username: string;
  message: string;
  timestamp: number;
  isAdmin?: boolean;
}

interface GuestbookEntry {
  id: string;
  name: string;
  message: string;
  timestamp: number;
  likes?: string[];
  replies?: GuestbookReply[];
}

const MAX_GUESTBOOK_REPLIES = 100;

function sanitize(str: string): string {
  return typeof str === "string" ? str.trim() : "";
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // 1. Verify CSRF Token
  const isCsrfValid = await verifyCsrfRequest(req);
  if (!isCsrfValid) {
    return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
  }

  // 2. Verify Session (admin fallbacks work dynamically through this)
  const session = await getVisitorSession(req);
  if (!session) {
    return res.status(401).json({ success: false, error: "You must be logged in to reply to entries" });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const { messageId, message } = body;
  if (typeof messageId !== "string" || !messageId || typeof message !== "string" || !message) {
    return res.status(400).json({ success: false, error: "messageId and message are required" });
  }

  const cleanMessage = sanitize(message);
  if (!cleanMessage) {
    return res.status(400).json({ success: false, error: "Reply message cannot be empty" });
  }

  if (cleanMessage.length > 200) {
    return res.status(400).json({ success: false, error: "Reply must be under 200 characters" });
  }

  // 2.5 Blocked words validation
  let blockedWords: string[];
  try {
    blockedWords = (await kv.get<string[]>("admin:blocked_words")) || [];
  } catch (error) {
    console.error("Guestbook reply moderation lookup failed:", error);
    return res.status(503).json({ success: false, error: "Reply moderation is temporarily unavailable." });
  }

  if (blockedWords.some((word) => cleanMessage.toLowerCase().includes(word))) {
    return res.status(400).json({ success: false, error: "Your reply contains prohibited terms." });
  }

  try {
    const newReply: GuestbookReply = {
      id: crypto.randomUUID(),
      username: session.username,
      message: cleanMessage,
      timestamp: Date.now(),
      isAdmin: matchesAdminUsername(
        session.username,
        await getSecret("ADMIN_USERNAME")
      ),
    };

    let found = false;
    let full = false;
    await kv.update<GuestbookEntry[]>(
      "guestbook",
      (entries) => {
        found = false;
        full = false;
        return entries.map((entry) => {
          if (entry.id !== messageId) return entry;
          found = true;
          const replies = entry.replies || [];
          if (replies.length >= MAX_GUESTBOOK_REPLIES) {
            full = true;
            return entry;
          }
          return { ...entry, replies: [...replies, newReply] };
        });
      },
      []
    );
    if (!found) {
      return res.status(404).json({ success: false, error: "Guestbook entry not found" });
    }
    if (full) {
      return res.status(409).json({ success: false, error: "This guestbook entry has reached its reply limit." });
    }

    // Send Discord Webhook notification
    try {
      const { sendDiscordWebhook } = await import("../../../lib/discord");
      await sendDiscordWebhook({
        title: "✉️ New Guestbook Reply",
        color: 15844367, // #F1C40F
        description: cleanMessage,
        fields: [
          { name: "Author", value: session.username, inline: true },
          { name: "Parent Message ID", value: messageId, inline: true },
          { name: "Timestamp", value: new Date().toLocaleString(), inline: true }
        ]
      });
    } catch (whErr) {
      console.error("Failed to send guestbook reply webhook:", whErr);
    }

    return res.status(200).json({ success: true, reply: newReply });
  } catch (error) {
    console.error("Guestbook reply API error:", error);
    return res.status(500).json({ success: false, error: "Database write failed" });
  }
}
