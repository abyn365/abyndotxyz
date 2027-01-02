import type { NextApiRequest, NextApiResponse } from "next";
import { getCloudflareBindings } from "../../../lib/cloudflare";
import { isPublicMediaKey } from "../../../lib/r2";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.status(405).end();
    return;
  }

  const segments = req.query.key;
  const keyParts = Array.isArray(segments) ? segments : [segments || ""];
  if (!isPublicMediaKey(keyParts)) {
    res.status(404).end();
    return;
  }

  try {
    const { MEDIA } = await getCloudflareBindings();
    const object = await MEDIA.get(keyParts.join("/"));
    if (!object) {
      res.status(404).end();
      return;
    }

    const contentType = object.httpMetadata?.contentType || "application/octet-stream";
    res.setHeader("Content-Type", contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (
      keyParts[0] === "misc" &&
      !/^image\/(?:png|jpeg|gif|webp|avif)$/i.test(contentType)
    ) {
      const fileName = keyParts[1].replace(/[^a-zA-Z0-9._-]/g, "_") || "download";
      res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    }
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("ETag", object.httpEtag);
    if (req.method === "HEAD") {
      res.status(200).end();
      return;
    }

    res.status(200).send(Buffer.from(await object.arrayBuffer()));
  } catch (error) {
    console.error("Failed to read media from R2:", error);
    res.status(500).json({ error: "Failed to load media" });
  }
}
