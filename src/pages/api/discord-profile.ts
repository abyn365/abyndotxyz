import type { NextApiRequest, NextApiResponse } from "next";
import type { DiscordProfileData } from "../../@types/discord-profile.type";
import { DISCORD_ID } from "../../lib/discord";
import { normalizeDiscordProfile } from "../../lib/discord-profile";

const PROFILE_URL = `https://dcdn.dstn.to/profile/${DISCORD_ID}`;
const PROFILE_CACHE_KEY = new Request("https://diri.pp.ua/api/discord-profile");
const PROFILE_CACHE_TTL = 24 * 60 * 60;
const RESPONSE_CACHE_CONTROL = "public, max-age=3600, s-maxage=86400";

interface MemoryProfileCache {
  profile: DiscordProfileData;
  expiresAt: number;
}

let memoryCache: MemoryProfileCache | null = null;
let pendingProfileRequest: Promise<DiscordProfileData> | null = null;

function getWorkerCache(): Cache | undefined {
  const workerCaches = globalThis.caches as
    | (CacheStorage & { default?: Cache })
    | undefined;
  return workerCaches?.default;
}

async function getCachedProfile(
  cache?: Cache
): Promise<DiscordProfileData | null> {
  try {
    const response = await cache?.match(PROFILE_CACHE_KEY);
    if (response) {
      const profile = normalizeDiscordProfile(await response.json());
      if (profile) return profile;
      console.error("Discord profile edge-cache contained invalid data.");
    }
  } catch (error) {
    console.error("Discord profile edge-cache read failed:", error);
  }

  if (memoryCache && memoryCache.expiresAt > Date.now()) {
    return memoryCache.profile;
  }

  memoryCache = null;
  return null;
}

async function fetchProfile(): Promise<DiscordProfileData> {
  const response = await fetch(PROFILE_URL, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Profile endpoint returned ${response.status}`);
  }

  const profile = normalizeDiscordProfile(await response.json());
  if (!profile) {
    throw new Error("Profile endpoint returned an invalid response");
  }

  return profile;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<DiscordProfileData | { error: string }>
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const cache = getWorkerCache();
  const cachedProfile = await getCachedProfile(cache);
  if (cachedProfile) {
    res.setHeader("Cache-Control", RESPONSE_CACHE_CONTROL);
    return res.status(200).json(cachedProfile);
  }

  let request = pendingProfileRequest;
  if (!request) {
    request = fetchProfile();
    pendingProfileRequest = request;
  }

  let profile: DiscordProfileData;
  try {
    profile = await request;
  } catch (error) {
    console.error("Discord profile fetch failed:", error);
    res.setHeader("Cache-Control", "no-store");
    return res
      .status(502)
      .json({ error: "Discord profile is temporarily unavailable." });
  } finally {
    if (pendingProfileRequest === request) {
      pendingProfileRequest = null;
    }
  }

  memoryCache = {
    profile,
    expiresAt: Date.now() + PROFILE_CACHE_TTL * 1000,
  };

  try {
    await cache?.put(
      PROFILE_CACHE_KEY,
      new Response(JSON.stringify(profile), {
        headers: {
          "Cache-Control": `public, max-age=${PROFILE_CACHE_TTL}`,
          "Content-Type": "application/json; charset=utf-8",
        },
      })
    );
  } catch (error) {
    console.error("Discord profile edge-cache write failed:", error);
  }

  res.setHeader("Cache-Control", RESPONSE_CACHE_CONTROL);
  return res.status(200).json(profile);
}
