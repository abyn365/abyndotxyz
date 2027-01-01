import type { NextApiRequest, NextApiResponse } from "next";
import { kv } from "../../lib/kv";
import { searchPaxsenixMusic, type YouTubeMusicTrack } from "../../lib/paxsenix";

type MusicSearchResponse = {
  tracks?: YouTubeMusicTrack[];
  error?: string;
};

const CACHE_SECONDS = 10 * 60;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<MusicSearchResponse>
) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!query || query.length > 120) {
    return res.status(400).json({ error: "Search text must be 1 to 120 characters." });
  }

  const apiKey = process.env.PAXSENIX_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "Music search is not configured." });
  }

  const cacheKey = `music-search:${query.toLowerCase()}`;
  let cached: YouTubeMusicTrack[] | null = null;
  try {
    cached = await kv.get<YouTubeMusicTrack[]>(cacheKey);
  } catch (error) {
    console.warn("Music search cache read failed:", error);
  }
  if (cached) return res.status(200).json({ tracks: cached });

  try {
    const tracks = await searchPaxsenixMusic(query, apiKey);
    try {
      await kv.set(cacheKey, tracks, { ex: CACHE_SECONDS });
    } catch (error) {
      console.warn("Music search cache write failed:", error);
    }
    return res.status(200).json({ tracks });
  } catch (error) {
    console.error("Music search failed:", error);
    return res.status(502).json({ error: "Could not load music search results." });
  }
}
