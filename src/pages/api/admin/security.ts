import type { NextApiRequest, NextApiResponse } from "next";
import { getAdminSession, verifyCsrfRequest } from "../../../lib/auth";
import {
  addIpBan,
  getIpBans,
  getRecentIpVisits,
  normalizeIp,
  pruneExpiredIpVisits,
  removeIpBan,
} from "../../../lib/ip-security";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getAdminSession(req);
  if (!session) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }

  if (req.method === "GET") {
    try {
      const requestedPage = Number(req.query.page);
      const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
      const [visits, banPage] = await Promise.all([
        getRecentIpVisits(),
        getIpBans(page),
      ]);
      return res.status(200).json({
        success: true,
        visits,
        bans: banPage.bans,
        banPage: {
          page: banPage.page,
          total: banPage.total,
          totalPages: banPage.totalPages,
        },
      });
    } catch (error) {
      console.error("[IP security] Failed to load admin records:", error);
      return res.status(500).json({ success: false, error: "Failed to load IP security records" });
    }
  }

  if (req.method !== "POST" && req.method !== "DELETE") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  if (!(await verifyCsrfRequest(req))) {
    return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
  }

  if (req.method === "DELETE" && req.body?.pruneExpired === true) {
    try {
      const deleted = await pruneExpiredIpVisits();
      return res.status(200).json({ success: true, deleted });
    } catch (error) {
      console.error("[IP security] Failed to prune expired visitor logs:", error);
      return res.status(500).json({ success: false, error: "Failed to prune expired visitor logs" });
    }
  }

  const ip = normalizeIp(req.body?.ip);
  if (!ip) {
    return res.status(400).json({ success: false, error: "Enter a valid IPv4 or IPv6 address" });
  }

  try {
    if (req.method === "POST") {
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 200) : "";
      await addIpBan(ip, reason, session.username);
      return res.status(200).json({ success: true });
    }

    await removeIpBan(ip);
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("[IP security] Failed to update IP ban:", error);
    return res.status(500).json({ success: false, error: "Failed to update IP ban" });
  }
}
