import type { YouTubeMusicTrack } from "./paxsenix";

function tokens(value: string): Set<string> {
  return new Set(
    value
      .normalize("NFKD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/\b(official|audio|video|lyrics|lyric|hd|4k)\b/g, " ")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  );
}

function similarity(expected: string, actual: string): number {
  const left = tokens(expected);
  const right = tokens(actual);
  if (!left.size || !right.size) return 0;
  const common = [...left].filter((token) => right.has(token)).length;
  const coverage = common / left.size;
  const overlap = common / new Set([...left, ...right]).size;
  return coverage * 0.7 + overlap * 0.3;
}

function artistSimilarity(expected: string, actual: string): number {
  const left = tokens(expected);
  const right = tokens(actual);
  if (!left.size || !right.size) return 0;
  const common = [...left].filter((token) => right.has(token)).length;
  return common / new Set([...left, ...right]).size;
}

export function matchYouTubeMusicTrack(
  title: string,
  artist: string,
  candidates: YouTubeMusicTrack[]
): YouTubeMusicTrack | null {
  const ranked = candidates
    .map((track) => {
      const titleScore = similarity(title, track.title);
      const artistScore = artistSimilarity(artist, track.artist.replace(/\s+-\s+Topic$/i, ""));
      return { track, titleScore, artistScore, score: titleScore * 0.68 + artistScore * 0.32 };
    })
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.titleScore < 0.6 || best.artistScore < 0.6 || best.score < 0.7) {
    return null;
  }
  if (ranked[1] && best.score - ranked[1].score < 0.03) {
    return null;
  }
  return best.track;
}
