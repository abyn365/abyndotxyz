import type { NextApiRequest, NextApiResponse } from "next";
import { getAdminSession, getVisitorSession, verifyCsrfRequest } from "../../../lib/auth";
import { getPostBySlug, savePost, deletePost, getLikes, getComments } from "../../../lib/blog";
import { getSecret } from "../../../lib/secrets";
import { matchesAdminUsername } from "../../../lib/identity";
import { isCommunityEntryOwner, toPublicCommunityEntry } from "../../../lib/community";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug } = req.query;
  const method = req.method;

  if (!slug || typeof slug !== "string") {
    return res.status(400).json({ success: false, error: "Invalid slug parameter" });
  }

  if (method === "GET") {
    try {
      const post = await getPostBySlug(slug);
      if (!post) {
        return res.status(404).json({ success: false, error: "Blog post not found" });
      }

      // Check if draft and if user is admin
      if (!post.published) {
        const adminSession = await getAdminSession(req);
        if (!adminSession) {
          return res.status(404).json({ success: false, error: "Blog post not found" });
        }
      }

      const likes = await getLikes(slug);
      const adminUsername = await getSecret("ADMIN_USERNAME");
      const comments = await getComments(slug);
      const visitorSession = await getVisitorSession(req);

      return res.status(200).json({
        success: true,
        post,
        likes,
        comments: comments
          .sort((a, b) => a.createdAt - b.createdAt)
          .map((comment) => toPublicCommunityEntry({
            ...comment,
            isAdmin: matchesAdminUsername(comment.username, adminUsername),
            isOwner: isCommunityEntryOwner(visitorSession, comment),
          })),
      });
    } catch (error) {
      console.error(`Failed to fetch post "${slug}":`, error);
      return res.status(500).json({ success: false, error: "Failed to load blog post" });
    }
  }

  if (method === "PUT") {
    // 1. Verify CSRF
    const isCsrfValid = await verifyCsrfRequest(req);
    if (!isCsrfValid) {
      return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
    }

    // 2. Verify Admin Session
    const adminSession = await getAdminSession(req);
    if (!adminSession) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }

    const { title, description, content, coverImage, published, tags } = req.body;

    if (!title || !content) {
      return res.status(400).json({ success: false, error: "Title and content are required" });
    }

    try {
      const existing = await getPostBySlug(slug);
      if (!existing) {
        return res.status(404).json({ success: false, error: "Blog post not found" });
      }

      const updatedPost = {
        ...existing,
        title: title.trim(),
        description: (description || "").trim(),
        content: content.trim(),
        coverImage: coverImage || "",
        published: !!published,
        tags: Array.isArray(tags) ? tags : [],
        updatedAt: Date.now(),
      };

      await savePost(updatedPost);
      try {
        await res.revalidate("/blog");
        await res.revalidate(`/blog/${slug}`);
      } catch (err) {
        console.error(`Failed to revalidate blog:`, err);
      }
      return res.status(200).json({ success: true, post: updatedPost });
    } catch (error) {
      console.error(`Failed to update post "${slug}":`, error);
      return res.status(500).json({ success: false, error: "Failed to update blog post" });
    }
  }

  if (method === "DELETE") {
    // 1. Verify CSRF
    const isCsrfValid = await verifyCsrfRequest(req);
    if (!isCsrfValid) {
      return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
    }

    // 2. Verify Admin Session
    const adminSession = await getAdminSession(req);
    if (!adminSession) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }

    try {
      const existing = await getPostBySlug(slug);
      if (!existing) {
        return res.status(404).json({ success: false, error: "Blog post not found" });
      }

      await deletePost(slug);
      try {
        await res.revalidate("/blog");
        await res.revalidate(`/blog/${slug}`);
      } catch (err) {
        console.error(`Failed to revalidate blog:`, err);
      }
      return res.status(200).json({ success: true, message: "Post deleted successfully" });
    } catch (error) {
      console.error(`Failed to delete post "${slug}":`, error);
      return res.status(500).json({ success: false, error: "Failed to delete blog post" });
    }
  }

  return res.status(405).json({ success: false, error: "Method not allowed" });
}
