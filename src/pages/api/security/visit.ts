import type { NextApiRequest, NextApiResponse } from "next";
import { normalizeIp, normalizeVisitPath, recordIpVisit } from "../../../lib/ip-security";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  const ip = normalizeIp(req.headers["cf-connecting-ip"]?.toString() || "");
  if (!ip) {
    return res.status(204).end();
  }

  try {
    await recordIpVisit(
      ip,
      normalizeVisitPath(req.body?.path),
      req.headers["user-agent"]?.toString()
    );
    return res.status(204).end();
  } catch (error) {
    console.error("[IP security] Failed to record site visit:", error);
    return res.status(500).json({ success: false, error: "Failed to record visit" });
  }
}
