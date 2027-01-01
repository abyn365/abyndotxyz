import { getPostBySlug } from "#lib/blog";
import { createOgImage } from "#lib/og-image";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params }) => {
  let title = "abyn";
  let subtitle = "// building in silence";
  let coverImage = "";

  try {
    const post = await getPostBySlug(params.slug);
    if (post?.published) {
      title = post.title;
      subtitle = post.description ? `// ${post.description}` : subtitle;
      coverImage = post.coverImage || "";
    }
  } catch (error) {
    console.error("Failed to load post data for dynamic OG image:", error);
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

  return new Response(createOgImage({
    title,
    subtitle,
    label: params.slug,
    coverImage: resolvedCoverImage,
  }), {
    headers: {
      "Cache-Control": "public, max-age=60",
      "Content-Type": "image/svg+xml; charset=utf-8",
    },
  });
};
