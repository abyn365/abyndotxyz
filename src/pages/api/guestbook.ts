import type { NextApiRequest, NextApiResponse } from "next";
import { kv } from "../../lib/kv";
import { getVisitorSession, verifyCsrfRequest } from "../../lib/auth";
import { getSecret } from "../../lib/secrets";
import { matchesAdminUsername } from "../../lib/identity";
import { isCommunityEntryOwner, toPublicCommunityEntry } from "../../lib/community";
import { normalizeIp } from "../../lib/ip-security";

interface GuestbookEntry {
  id: string;
  name: string;
  message: string;
  timestamp: number;
  likes?: string[];
  isAdmin?: boolean;
  ownerId?: string;
  authorIp?: string | null;
  replies?: GuestbookReply[];
}

interface GuestbookReply {
  id: string;
  username: string;
  message: string;
  timestamp: number;
  isAdmin?: boolean;
}

function sanitize(str: string): string {
  return typeof str === "string" ? str.trim() : "";
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === "GET") {
    try {
      const messages = (await kv.get<GuestbookEntry[]>("guestbook")) || [];
      const adminUsername = await getSecret("ADMIN_USERNAME");
      const session = await getVisitorSession(req);
      const sorted = [...messages]
        .sort((a, b) => b.timestamp - a.timestamp)
        .map((entry) => ({
          ...toPublicCommunityEntry(entry),
          isAdmin: entry.isAdmin || matchesAdminUsername(entry.name, adminUsername),
          isOwner: isCommunityEntryOwner(session, entry),
          replies: entry.replies?.map((reply) => ({
            ...reply,
            isAdmin: reply.isAdmin || matchesAdminUsername(reply.username, adminUsername),
          })),
        }));
      return res.status(200).json({ success: true, messages: sorted });
    } catch (error) {
      console.error("Guestbook GET error:", error);
      return res.status(500).json({ success: false, error: "Failed to fetch messages" });
    }
  }

  if (req.method === "POST") {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { name, message, token } = body;

    // 1. Resolve Session to check if logged in
    const session = await getVisitorSession(req);

    // 2. Define cleanName: override with session username if logged in
    let cleanName = "";
    if (session) {
      cleanName = session.username;
    } else {
      cleanName = sanitize(name);
    }

    const cleanMessage = sanitize(message);

    if (!cleanName || !cleanMessage) {
      return res.status(400).json({ success: false, error: "Name and message are required" });
    }

    if (cleanName.length > 40) {
      return res.status(400).json({ success: false, error: "Name must be under 40 characters" });
    }

    if (cleanMessage.length > 300) {
      return res.status(400).json({ success: false, error: "Message must be under 300 characters" });
    }

    // 2.5 Blocked words validation
    let blockedWords: string[];
    try {
      blockedWords = (await kv.get<string[]>("admin:blocked_words")) || [];
    } catch (error) {
      console.error("Guestbook moderation lookup failed:", error);
      return res.status(503).json({ success: false, error: "Guestbook moderation is temporarily unavailable." });
    }
    const messageLower = cleanMessage.toLowerCase();
    const nameLower = cleanName.toLowerCase();
    const hasBlockedWord = blockedWords.some((word) => 
      messageLower.includes(word) || nameLower.includes(word)
    );

    if (hasBlockedWord) {
      return res.status(400).json({ success: false, error: "Your message or name contains prohibited terms." });
    }

    // 3. Validation for guests (non-logged-in)
    if (!session) {
      const cleanNameLower = cleanName.toLowerCase();

      // Block spoofing admin account
      const adminUser = (await getSecret("ADMIN_USERNAME")) || "abyn";
      if (cleanNameLower === adminUser.toLowerCase()) {
        return res.status(403).json({ success: false, error: "This name is reserved for the administrator. Please log in." });
      }

      // Block spoofing registered visitor accounts
      const exists = await kv.get(`visitor:user:${cleanNameLower}`);
      if (exists) {
        return res.status(403).json({ success: false, error: "This name belongs to a registered account. Please log in." });
      }
    }

    // Verify Cloudflare Turnstile Token
    const turnstileSecret = await getSecret("TURNSTILE_SECRET_KEY");
    if (!turnstileSecret) {
      console.error("Guestbook posting is unavailable because Turnstile is not configured.");
      return res.status(503).json({ success: false, error: "Guestbook posting is not configured" });
    }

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
        return res.status(400).json({
          success: false,
          error: "Security verification failed. Please try again.",
        });
      }
    } catch (verifyErr) {
      console.error("Turnstile verification error:", verifyErr);
      return res.status(500).json({
        success: false,
        error: "Failed to verify security token. Please try again later.",
      });
    }

    try {
      const newEntry: GuestbookEntry = {
        id: crypto.randomUUID(),
        name: cleanName,
        message: cleanMessage,
        timestamp: Date.now(),
        likes: [],
        ownerId: session?.accountId,
        authorIp: normalizeIp(
          typeof req.headers["cf-connecting-ip"] === "string"
            ? req.headers["cf-connecting-ip"]
            : ""
        ),
        isAdmin: matchesAdminUsername(cleanName, await getSecret("ADMIN_USERNAME")),
      };

      const entries = await kv.update<GuestbookEntry[]>(
        "guestbook",
        (entries) => entries.length >= 200 ? entries : [newEntry, ...entries],
        []
      );
      if (!entries.some((entry) => entry.id === newEntry.id)) {
        return res.status(409).json({
          success: false,
          error: "The guestbook has reached its entry limit.",
        });
      }

      // Send Discord Webhook notification
      try {
        const { sendDiscordWebhook } = await import("../../lib/discord");
        await sendDiscordWebhook({
          title: "📖 New Guestbook Entry",
          color: 16187519, // #F7007F
          description: cleanMessage,
          fields: [
            { name: "Name", value: cleanName, inline: true },
            { name: "Timestamp", value: new Date().toLocaleString(), inline: true }
          ]
        });
      } catch (whErr) {
        console.error("Failed to send guestbook webhook:", whErr);
      }

      return res.status(200).json({
        success: true,
        entry: toPublicCommunityEntry({
          ...newEntry,
          isOwner: isCommunityEntryOwner(session, newEntry),
        }),
      });
    } catch (dbErr) {
      console.error("Guestbook POST DB error:", dbErr);
      return res.status(500).json({ success: false, error: "Database save failed" });
    }
  }

  if (req.method === "PATCH" || req.method === "DELETE") {
    if (!(await verifyCsrfRequest(req))) {
      return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { id, message } = body;
    if (typeof id !== "string" || !id || id.length > 100) {
      return res.status(400).json({ success: false, error: "A valid entry ID is required" });
    }

    const session = await getVisitorSession(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "You must be signed in to manage entries" });
    }

    if (req.method === "PATCH") {
      if (typeof message !== "string") {
        return res.status(400).json({ success: false, error: "Message is required" });
      }
      const cleanMessage = sanitize(message);
      if (!cleanMessage) {
        return res.status(400).json({ success: false, error: "Message cannot be empty" });
      }
      if (cleanMessage.length > 300) {
        return res.status(400).json({ success: false, error: "Message must be under 300 characters" });
      }

      let blockedWords: string[];
      try {
        blockedWords = (await kv.get<string[]>("admin:blocked_words")) || [];
      } catch (error) {
        console.error("Guestbook moderation lookup failed:", error);
        return res.status(503).json({ success: false, error: "Guestbook moderation is temporarily unavailable." });
      }
      if (blockedWords.some((word) => cleanMessage.toLowerCase().includes(word))) {
        return res.status(400).json({ success: false, error: "Your message contains prohibited terms." });
      }

      try {
        let found = false;
        let authorized = false;
        let updatedEntry: GuestbookEntry | undefined;
        await kv.update<GuestbookEntry[]>(
          "guestbook",
          (current) => {
            found = false;
            authorized = false;
            updatedEntry = undefined;
            return current.map((candidate) => {
              if (candidate.id !== id) return candidate;
              found = true;
              authorized = isCommunityEntryOwner(session, candidate);
              if (!authorized) return candidate;
              updatedEntry = { ...candidate, message: cleanMessage };
              return updatedEntry;
            });
          },
          []
        );
        if (!found) {
          return res.status(404).json({ success: false, error: "Guestbook entry not found" });
        }
        if (!authorized || !updatedEntry) {
          return res.status(403).json({ success: false, error: "You are not authorized to edit this entry" });
        }
        return res.status(200).json({
          success: true,
          entry: toPublicCommunityEntry({
            ...updatedEntry,
            isOwner: isCommunityEntryOwner(session, updatedEntry),
          }),
        });
      } catch (error) {
        console.error("Guestbook PATCH error:", error);
        return res.status(500).json({ success: false, error: "Failed to update guestbook entry" });
      }
    }

    try {
      const entries = (await kv.get<GuestbookEntry[]>("guestbook")) || [];
      const entry = entries.find((candidate) => candidate.id === id);
      if (!entry) {
        return res.status(404).json({ success: false, error: "Guestbook entry not found" });
      }
      if (!isCommunityEntryOwner(session, entry)) {
        return res.status(403).json({ success: false, error: "You are not authorized to delete this entry" });
      }

      await kv.update<GuestbookEntry[]>(
        "guestbook",
        (current) => current.filter((candidate) => candidate.id !== id),
        []
      );
      return res.status(200).json({ success: true });
    } catch (error) {
      console.error("Guestbook DELETE error:", error);
      return res.status(500).json({ success: false, error: "Failed to delete guestbook entry" });
    }
  }

  return res.status(405).json({ success: false, error: "Method not allowed" });
}
