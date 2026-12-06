import type { NextApiRequest, NextApiResponse } from "next";
import { getCloudflareBindings } from "../../../lib/cloudflare";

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
  if (
    keyParts.some((part) => part === "." || part === ".." || part.includes("\0")) ||
    keyParts[0] !== "blog" ||
    keyParts[1] !== "assets"
  ) {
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

    res.setHeader("Content-Type", object.httpMetadata?.contentType || "application/octet-stream");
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
