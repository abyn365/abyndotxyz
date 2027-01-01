import type { NextApiRequest, NextApiResponse } from "next";

export default function handler(_req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Allow", "GET, HEAD");
  return res.status(410).json({
    success: false,
    error: "Blog comments are no longer available.",
  });
}
