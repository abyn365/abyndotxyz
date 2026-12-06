import type { NextApiRequest, NextApiResponse } from "next";
import { getPostBySlug } from "../../../lib/blog";
import { createOgImage } from "../../../lib/og-image";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const slug = typeof req.query.slug === "string" ? req.query.slug : "";
  let title = "abyn";
  let subtitle = "// building in silence";
  let coverImage = "";

  if (slug) {
    try {
      const post = await getPostBySlug(slug);
      if (post?.published) {
        title = post.title;
        subtitle = post.description ? `// ${post.description}` : subtitle;
        coverImage = post.coverImage || "";
      }
    } catch (error) {
      console.error("Failed to load post data for dynamic OG image:", error);
    }
  }

  let resolvedCoverImage: string | undefined;
  if (coverImage) {
    try {
      const url = new URL(coverImage, "https://diri.pp.ua");
      if (url.protocol === "https:" || url.protocol === "http:") {
        resolvedCoverImage = url.toString();
      }
    } catch {
      resolvedCoverImage = undefined;
    }
  }

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=60");
  res.status(200).send(
    createOgImage({
      title,
      subtitle,
      label: slug,
      coverImage: resolvedCoverImage,
    })
  );
}
