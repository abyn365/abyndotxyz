export interface YouTubeMusicTrack {
  videoId: string;
  title: string;
  artist: string;
  thumbnail: string;
  duration: string;
  isExplicit: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const parsePaxsenixMusicSearch = (
  value: unknown
): YouTubeMusicTrack[] | null => {
  if (!isRecord(value) || value.ok !== true || !Array.isArray(value.result)) {
    return null;
  }

  return value.result.flatMap((item): YouTubeMusicTrack[] => {
    if (
      !isRecord(item) ||
      typeof item.videoId !== "string" ||
      !/^[\w-]{11}$/.test(item.videoId) ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      typeof item.author !== "string" ||
      !item.author.trim() ||
      typeof item.thumbnail !== "string" ||
      typeof item.duration !== "string"
    ) {
      return [];
    }

    try {
      if (new URL(item.thumbnail).protocol !== "https:") return [];
    } catch {
      return [];
    }

    return [
      {
        videoId: item.videoId,
        title: item.title.trim(),
        artist: item.author.trim(),
        thumbnail: item.thumbnail,
        duration: item.duration,
        isExplicit: item.isExplicit === true,
      },
    ];
  });
};

export const searchPaxsenixMusic = async (
  query: string,
  apiKey: string
): Promise<YouTubeMusicTrack[]> => {
  const url = new URL("https://api.paxsenix.org/yt-music/search");
  url.searchParams.set("q", query);

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`PaxSenix music search failed with status ${response.status}`);
  }

  const tracks = parsePaxsenixMusicSearch(await response.json());
  if (!tracks) throw new Error("PaxSenix returned an invalid music search result");
  return tracks;
};
