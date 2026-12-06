import type { NextApiRequest, NextApiResponse } from "next";
import { createOgImage } from "../../lib/og-image";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const { searchParams } = new URL(req.url || "/", "https://diri.pp.ua");
  const title = searchParams.get("title") ?? "abyn";
  const subtitle = searchParams.get("sub") ?? "// building in silence";

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=60");
  res.status(200).send(createOgImage({ title, subtitle, label: "" }));
}
