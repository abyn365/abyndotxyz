import type { NextApiRequest, NextApiResponse } from "next";
import { kv } from "../../lib/kv";

export interface LyricsLine {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  words?: Array<{
    startMs: number;
    endMs: number;
    text: string;
  }>;
  translation?: string;
  romanization?: string;
  isBackground?: boolean;
}

export interface LyricsMetadata {
  title?: string;
  artist?: string;
  album?: string;
  albumArt?: string;
  durationMs?: number;
  source?: string;
}

export interface LyricsResult {
  lines: LyricsLine[];
  hasTimestamps: boolean;
  hasWordTiming?: boolean;
  ttml?: string;
  plainLyrics?: string;
  metadata: LyricsMetadata;
  error?: string;
}

function parseTtmlTime(value?: string): number | null {
  if (!value) return null;
  const clock = value.match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
  if (clock) {
    return (
      Number(clock[1] || 0) * 3_600_000 +
      Number(clock[2]) * 60_000 +
      Number(clock[3]) * 1000
    );
  }
  const seconds = Number(value.replace(/s$/, ""));
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

async function fetchAmll(
  artist: string,
  song: string,
  album?: string
): Promise<LyricsResult | null> {
  const params = new URLSearchParams({
    musicName: song,
    artistName: artist,
  });
  if (album) params.set("albumName", album);

  const searchResponse = await fetch(
    `https://api.amll.dev/v1/lyrics/search?${params.toString()}`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!searchResponse.ok) return null;

  const searchData = await searchResponse.json();
  const item = searchData?.data?.items?.[0];
  if (!item?.id) return null;

  const getResponse = await fetch(
    `https://api.amll.dev/v1/lyrics/get?id=${encodeURIComponent(item.id)}`,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!getResponse.ok) return null;

  const getData = await getResponse.json();
  const ttml =
    typeof getData?.data?.lyrics === "string"
      ? getData.data.lyrics
      : typeof getData?.data?.ttml === "string"
        ? getData.data.ttml
        : null;
  if (!ttml) return null;
  const lines: LyricsLine[] = [];
  const paragraphRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let paragraphMatch: RegExpExecArray | null;
  while ((paragraphMatch = paragraphRegex.exec(ttml))) {
    const attributes = paragraphMatch[1];
    const begin = attributes.match(/\bbegin="([^"]+)"/i)?.[1];
    const end = attributes.match(/\bend="([^"]+)"/i)?.[1];
    const startMs = parseTtmlTime(begin);
    const endMs = parseTtmlTime(end);
    if (startMs === null) continue;

    const paragraph = paragraphMatch[2];
    const words: LyricsLine["words"] = [];
    const spanRegex = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;
    let spanMatch: RegExpExecArray | null;
    while ((spanMatch = spanRegex.exec(paragraph))) {
      const spanBegin = spanMatch[1].match(/\bbegin="([^"]+)"/i)?.[1];
      const spanEnd = spanMatch[1].match(/\bend="([^"]+)"/i)?.[1];
      const spanStart = parseTtmlTime(spanBegin);
      const spanEndMs = parseTtmlTime(spanEnd);
      const text = spanMatch[2].replace(/<[^>]+>/g, "").trim();
      if (spanStart !== null && spanEndMs !== null && text) {
        words.push({ startMs: spanStart, endMs: spanEndMs, text });
      }
    }

    const text = paragraph
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;

    lines.push({
      id: `amll-${lines.length}`,
      startMs,
      endMs: endMs ?? startMs + 8000,
      text,
      words: words.length > 0 ? words : undefined,
    });
  }

  if (!lines.length) return null;
  const hasWordTiming = lines.some((line) => (line.words?.length || 0) > 0);
  return {
    lines,
    hasTimestamps: lines.every((line) => line.endMs > line.startMs),
    hasWordTiming,
    ttml,
    metadata: {
      title: item.musicNames?.[0] || song,
      artist: item.artistNames?.[0] || artist,
      album: item.albumNames?.[0] || album,
      source: "amll",
    },
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { artist, song, album, duration } = req.query;

  if (!artist || typeof artist !== "string" || !song || typeof song !== "string") {
    return res.status(400).json({ error: "Missing or invalid artist or song parameters" });
  }

  const cleanArtist = artist.trim();
  const cleanSong = song.trim();
  const cleanAlbum = typeof album === "string" ? album.trim() : "";
  const cleanDuration = typeof duration === "string" ? duration.trim() : "";
  const cacheKey = `lyrics:${cleanArtist.toLowerCase()}:${cleanSong.toLowerCase()}:${cleanAlbum.toLowerCase()}:${cleanDuration}`;

  const emptyResult: LyricsResult = {
    lines: [],
    hasTimestamps: false,
    metadata: {},
    error: "No lyrics found",
  };

  try {
    // 1. Check D1 KV cache
    const cached = await kv.get<LyricsResult>(cacheKey);
    if (cached !== null) {
      return res.status(200).json(cached);
    }

    let result: LyricsResult | null = null;
    let lineFallback: LyricsResult | null = null;

    try {
      const amll = await fetchAmll(
        cleanArtist,
        cleanSong,
        cleanAlbum || undefined
      );
      if (amll?.hasWordTiming) result = amll;
      else lineFallback = amll;
    } catch (error) {
      console.warn("[AMLL lyrics lookup failed]", error);
    }

    if (!result) {
      // shortcut: AMLL and LRCLIB only, add providers once their APIs are approved and available.
      const lrclib = await fetchLrcLib(
        cleanArtist,
        cleanSong,
        cleanAlbum || undefined,
        cleanDuration ? Number(cleanDuration) : undefined
      );
      if (lrclib?.hasWordTiming) result = lrclib;
      else lineFallback ??= lrclib;
    }

    result ??= lineFallback ?? emptyResult;

    // Cache successful/failed results: 7 days for success, 6 hours for failure
    const isSuccess = result.lines.length > 0 || !!result.plainLyrics || !!result.ttml;
    const ttl = isSuccess ? 7 * 24 * 60 * 60 : 6 * 60 * 60;
    await kv.set(cacheKey, result, { ex: ttl });

    return res.status(200).json(result);
  } catch (err) {
    console.error("[API Lyrics Error]", err);
    return res.status(500).json({ error: "Failed to fetch or parse lyrics" });
  }
}

// ── LRCLIB FALLBACK HELPERS ──

async function fetchLrcLib(
  artist: string,
  title: string,
  album?: string,
  duration?: number
): Promise<LyricsResult | null> {
  const headers = {
    "User-Agent": "diri.pp.ua v3.0.0 (https://github.com/abyn365/abyndotxyz)",
    Accept: "application/json"
  };

  try {
    let url = "";
    if (duration && duration > 0) {
      const params = new URLSearchParams({
        artist_name: artist,
        track_name: title,
        album_name: album || "",
        duration: Math.round(duration).toString(),
      });
      url = `https://lrclib.net/api/get?${params.toString()}`;
    } else {
      const params = new URLSearchParams({
        artist_name: artist,
        track_name: title,
      });
      url = `https://lrclib.net/api/search?${params.toString()}`;
    }

    let response = await fetch(url, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    
    // If exact signature fetch with duration failed with 404, try searching as fallback
    if (!response.ok && duration && duration > 0 && response.status === 404) {
      const searchParams = new URLSearchParams({
        artist_name: artist,
        track_name: title,
      });
      response = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
    }

    if (!response.ok) return null;

    const data = await response.json();
    
    if (Array.isArray(data)) {
      if (data.length === 0) return null;
      
      // If we have duration, try to match the closest duration within 10s
      let best = data[0];
      if (duration && duration > 0) {
        const diffs = data.map((item: any) => Math.abs(item.duration - duration));
        const minDiffIdx = diffs.indexOf(Math.min(...diffs));
        if (minDiffIdx !== -1 && diffs[minDiffIdx] <= 10) {
          best = data[minDiffIdx];
        }
      }
      return processLrcLibItem(best);
    }

    return processLrcLibItem(data);
  } catch (err) {
    console.error("[LRCLIB fetch error]", err);
    return null;
  }
}

function processLrcLibItem(item: any): LyricsResult {
  const hasTimestamps = !!item.syncedLyrics && item.syncedLyrics.trim() !== "";
  const lines = hasTimestamps ? parseLrc(item.syncedLyrics) : [];

  return {
    lines,
    hasTimestamps,
    hasWordTiming: false,
    plainLyrics: item.plainLyrics || undefined,
    metadata: {
      title: item.trackName,
      artist: item.artistName,
      album: item.albumName,
      durationMs: item.duration * 1000,
      source: "lrclib",
    },
  };
}

function parseLrc(lrcText: string): LyricsLine[] {
  const lines = lrcText.split("\n");
  const parsedLines: LyricsLine[] = [];
  const timeRegex = /^\[(\d+):(\d+)(?:[.:](\d+))?\](.*)$/;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const match = trimmed.match(timeRegex);
    if (match) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      let ms = 0;
      if (match[3]) {
        const fractionStr = match[3];
        if (fractionStr.length === 2) {
          ms = parseInt(fractionStr, 10) * 10;
        } else if (fractionStr.length === 3) {
          ms = parseInt(fractionStr, 10);
        } else {
          ms = parseInt(fractionStr, 10) * Math.pow(10, 3 - fractionStr.length);
        }
      }

      const startMs = (minutes * 60 + seconds) * 1000 + ms;
      const text = match[4].trim();

      parsedLines.push({
        id: `lrc-${parsedLines.length}`,
        startMs,
        endMs: 0,
        text,
      });
    }
  }

  // Second pass: fill in endMs based on the start of the next line
  for (let i = 0; i < parsedLines.length; i++) {
    if (i < parsedLines.length - 1) {
      parsedLines[i].endMs = parsedLines[i + 1].startMs;
    } else {
      parsedLines[i].endMs = parsedLines[i].startMs + 8000;
    }
  }

  return parsedLines;
}
