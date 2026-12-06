import type { NextApiRequest, NextApiResponse } from "next";
import { getAdminSession, verifyCsrfRequest } from "../../../lib/auth";
import { getComments, getPosts, deleteComment } from "../../../lib/blog";
import { kv } from "../../../lib/kv";

interface GuestbookEntry {
  id: string;
  name: string;
  message: string;
  timestamp: number;
  likes?: string[];
  replies?: { id: string; username: string; message: string; timestamp: number }[];
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!(await getAdminSession(req))) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }

  if (req.method === "GET") {
    try {
      const [entries, posts] = await Promise.all([
        kv.get<GuestbookEntry[]>("guestbook"),
        getPosts(),
      ]);
      const commentGroups = await Promise.all(
        posts.map(async (post) =>
          (await getComments(post.slug)).map((comment) => ({
            ...comment,
            slug: post.slug,
            title: post.title,
          }))
        )
      );
      const comments = commentGroups.flat()
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 100);

      return res.status(200).json({
        success: true,
        entries: (entries || []).sort((a, b) => b.timestamp - a.timestamp).slice(0, 100),
        comments,
      });
    } catch (error) {
      console.error("[Admin moderation] Failed to load community content:", error);
      return res.status(500).json({ success: false, error: "Failed to load community content" });
    }
  }

  if (req.method !== "DELETE") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  if (!(await verifyCsrfRequest(req))) {
    return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
  }

  const { kind, id, slug } = req.body || {};
  if (typeof id !== "string" || (kind !== "guestbook" && kind !== "comment")) {
    return res.status(400).json({ success: false, error: "Invalid content selection" });
  }

  try {
    if (kind === "guestbook") {
      let found = false;
      await kv.update<GuestbookEntry[]>(
        "guestbook",
        (entries) => {
          found = entries.some((entry) => entry.id === id);
          return entries.filter((entry) => entry.id !== id);
        },
        []
      );
      if (!found) return res.status(404).json({ success: false, error: "Guestbook entry not found" });
    } else {
      if (typeof slug !== "string" || !slug) {
        return res.status(400).json({ success: false, error: "Blog post slug is required" });
      }
      const comments = await getComments(slug);
      if (!comments.some((comment) => comment.id === id)) {
        return res.status(404).json({ success: false, error: "Blog comment not found" });
      }
      await deleteComment(slug, id);
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("[Admin moderation] Failed to delete community content:", error);
    return res.status(500).json({ success: false, error: "Failed to delete content" });
  }
}
