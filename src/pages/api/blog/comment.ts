import type { NextApiRequest, NextApiResponse } from "next";
import { getVisitorSession, getAdminSession, verifyCsrfRequest } from "../../../lib/auth";
import { getPostBySlug, getComments, addComment, deleteComment, updateComment } from "../../../lib/blog";
import { kv } from "../../../lib/kv";
import { getSecret } from "../../../lib/secrets";
import { matchesAdminUsername } from "../../../lib/identity";
import { isCommunityEntryOwner, toPublicCommunityEntry } from "../../../lib/community";
import { normalizeIp } from "../../../lib/ip-security";

function sanitize(str: string): string {
  return typeof str === "string" ? str.trim() : "";
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const method = req.method;

  if (method === "POST") {
    // 1. Verify CSRF
    const isCsrfValid = await verifyCsrfRequest(req);
    if (!isCsrfValid) {
      return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
    }

    // 2. Verify Visitor Session
    const visitorSession = await getVisitorSession(req);
    if (!visitorSession) {
      return res.status(401).json({ success: false, error: "You must be signed in to post comments" });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { slug, content } = body;
    if (typeof slug !== "string" || !slug || typeof content !== "string" || !content) {
      return res.status(400).json({ success: false, error: "Slug and content are required" });
    }

    const cleanContent = sanitize(content);
    if (!cleanContent) {
      return res.status(400).json({ success: false, error: "Comment cannot be empty" });
    }

    if (cleanContent.length > 500) {
      return res.status(400).json({ success: false, error: "Comment must be under 500 characters" });
    }

    // 2.5 Blocked words validation
    let blockedWords: string[];
    try {
      blockedWords = (await kv.get<string[]>("admin:blocked_words")) || [];
    } catch (error) {
      console.error("Blocked words validation failed:", error);
      return res.status(503).json({ success: false, error: "Comment moderation is temporarily unavailable." });
    }

    if (blockedWords.some((word) => cleanContent.toLowerCase().includes(word))) {
      return res.status(400).json({ success: false, error: "Your comment contains prohibited terms." });
    }

    try {
      // Verify post exists
      const post = await getPostBySlug(slug);
      if (!post) {
        return res.status(404).json({ success: false, error: "Blog post not found" });
      }

      // Add comment
      const comment = await addComment(
        slug,
        visitorSession.username,
        cleanContent,
        visitorSession.accountId,
        normalizeIp(
          typeof req.headers["cf-connecting-ip"] === "string"
            ? req.headers["cf-connecting-ip"]
            : ""
        )
      );
      if (!comment) {
        return res.status(409).json({
            success: false,
            error: "This post has reached its comment limit.",
        });
      }
      const adminUsername = await getSecret("ADMIN_USERNAME");

      // Send Discord Webhook notification
      try {
        const { sendDiscordWebhook } = await import("../../../lib/discord");
        const siteUrl = process.env.SITE_URL || "https://diri.pp.ua";
        await sendDiscordWebhook({
          title: "💬 New Blog Comment",
          color: 63347, // #00F773
          description: cleanContent,
          fields: [
            { name: "Post Slug", value: slug, inline: true },
            { name: "Author", value: visitorSession.username, inline: true },
            { name: "Post URL", value: `${siteUrl}/blog/${slug}`, inline: false }
          ]
        });
      } catch (whErr) {
        console.error("Failed to send comment webhook:", whErr);
      }

      return res.status(200).json({
        success: true,
        comment: toPublicCommunityEntry({
          ...comment,
          isAdmin: matchesAdminUsername(comment.username, adminUsername),
          isOwner: isCommunityEntryOwner(visitorSession, comment),
        }),
      });
    } catch (error) {
      console.error(`Error adding comment on post "${slug}":`, error);
      return res.status(500).json({ success: false, error: "Failed to post comment" });
    }
  }

  if (method === "PATCH") {
    if (!(await verifyCsrfRequest(req))) {
      return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
    }

    const visitorSession = await getVisitorSession(req);
    if (!visitorSession) {
      return res.status(401).json({ success: false, error: "You must be signed in to edit comments" });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { slug, commentId, content } = body;
    if (
      typeof slug !== "string" || !slug ||
      typeof commentId !== "string" || !commentId ||
      typeof content !== "string"
    ) {
      return res.status(400).json({ success: false, error: "Slug, commentId, and content are required" });
    }

    const cleanContent = sanitize(content);
    if (!cleanContent) {
      return res.status(400).json({ success: false, error: "Comment cannot be empty" });
    }
    if (cleanContent.length > 500) {
      return res.status(400).json({ success: false, error: "Comment must be under 500 characters" });
    }

    let blockedWords: string[];
    try {
      blockedWords = (await kv.get<string[]>("admin:blocked_words")) || [];
    } catch (error) {
      console.error("Blocked words validation failed:", error);
      return res.status(503).json({ success: false, error: "Comment moderation is temporarily unavailable." });
    }
    if (blockedWords.some((word) => cleanContent.toLowerCase().includes(word))) {
      return res.status(400).json({ success: false, error: "Your comment contains prohibited terms." });
    }

    try {
      const comments = await getComments(slug);
      const comment = comments.find((candidate) => candidate.id === commentId);
      if (!comment) {
        return res.status(404).json({ success: false, error: "Comment not found" });
      }
      if (!isCommunityEntryOwner(visitorSession, comment)) {
        return res.status(403).json({ success: false, error: "You are not authorized to edit this comment" });
      }

      const updatedComment = await updateComment(slug, commentId, cleanContent);
      if (!updatedComment) {
        return res.status(404).json({ success: false, error: "Comment not found" });
      }
      const adminUsername = await getSecret("ADMIN_USERNAME");
      return res.status(200).json({
        success: true,
        comment: toPublicCommunityEntry({
          ...updatedComment,
          isAdmin: matchesAdminUsername(updatedComment.username, adminUsername),
          isOwner: isCommunityEntryOwner(visitorSession, updatedComment),
        }),
      });
    } catch (error) {
      console.error(`Error updating comment "${commentId}" on post "${slug}":`, error);
      return res.status(500).json({ success: false, error: "Failed to update comment" });
    }
  }

  if (method === "DELETE") {
    // 1. Verify CSRF
    const isCsrfValid = await verifyCsrfRequest(req);
    if (!isCsrfValid) {
      return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { slug, commentId } = body;
    if (typeof slug !== "string" || !slug || typeof commentId !== "string" || !commentId) {
      return res.status(400).json({ success: false, error: "Slug and commentId are required" });
    }

    try {
      const comments = await getComments(slug);
      const comment = comments.find((c) => c.id === commentId);
      
      if (!comment) {
        return res.status(404).json({ success: false, error: "Comment not found" });
      }

      // Check authorization: must be either Admin or the Comment Author (visitor)
      const adminSession = await getAdminSession(req);
      const visitorSession = await getVisitorSession(req);

      const isAdmin = !!adminSession;
      const isAuthor = isCommunityEntryOwner(visitorSession, comment);

      if (!isAdmin && !isAuthor) {
        return res.status(403).json({ success: false, error: "You are not authorized to delete this comment" });
      }

      await deleteComment(slug, commentId);
      return res.status(200).json({ success: true, message: "Comment deleted successfully" });
    } catch (error) {
      console.error(`Error deleting comment "${commentId}" from post "${slug}":`, error);
      return res.status(500).json({ success: false, error: "Failed to delete comment" });
    }
  }

  return res.status(405).json({ success: false, error: "Method not allowed" });
}
