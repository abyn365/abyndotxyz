import type { NextApiRequest, NextApiResponse } from "next";
import { getAdminSession, verifyCsrfRequest } from "../../../lib/auth";
import { getCloudflareBindings } from "../../../lib/cloudflare";
import type { BlogMetadata, BlogPost } from "../../../lib/blog";
import type { Photo } from "../../../lib/photos";
import { migrateLegacyR2Url, migrateLegacyR2Urls } from "../../../lib/r2";
import { kv } from "../../../lib/kv";

async function readLegacyJson<T>(key: string): Promise<T | null> {
  const { MEDIA } = await getCloudflareBindings();
  const object = await MEDIA.get(key);
  if (!object) return null;
  return JSON.parse(new TextDecoder().decode(await object.arrayBuffer())) as T;
}

async function saveIfMissing(key: string, value: unknown): Promise<boolean> {
  if (await kv.get(key) !== null) return false;
  await kv.set(key, value);
  return true;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ success: false, error: "Method not allowed" });
    return;
  }

  if (!(await verifyCsrfRequest(req))) {
    res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
    return;
  }
  if (!(await getAdminSession(req))) {
    res.status(401).json({ success: false, error: "Unauthorized" });
    return;
  }

  try {
    const counts = { posts: 0, comments: 0, likes: 0, photos: 0 };
    const metadata = (await readLegacyJson<BlogMetadata[]>("blog/posts.json")) || [];
    counts.posts += Number(await saveIfMissing("blog:posts", metadata));

    for (const item of metadata) {
      const postKey = `blog/posts/${item.slug}.json`;
      const post = await readLegacyJson<BlogPost>(postKey);
      if (post) {
        post.coverImage = post.coverImage ? migrateLegacyR2Url(post.coverImage) : undefined;
        post.content = migrateLegacyR2Urls(post.content);
        counts.posts += Number(await saveIfMissing(`blog:post:${item.slug}`, post));
      }

      for (const kind of ["comments", "likes"] as const) {
        const key = `blog/${kind}/${item.slug}.json`;
        const value = await readLegacyJson<unknown[]>(key);
        if (value) {
          counts[kind] += Number(await saveIfMissing(`blog:${kind}:${item.slug}`, value));
        }
      }
    }

    const photos = (await readLegacyJson<Photo[]>("photos/index.json")) || [];
    for (const photo of photos) {
      photo.url = migrateLegacyR2Url(photo.url);
    }
    counts.photos += Number(await saveIfMissing("photos:index", photos));

    res.status(200).json({ success: true, imported: counts });
  } catch (error) {
    console.error("Failed to import legacy R2 records:", error);
    res.status(500).json({ success: false, error: "Failed to import legacy R2 records" });
  }
}
