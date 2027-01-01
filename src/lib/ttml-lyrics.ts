import type { AmllLyricResult } from "@applemusic-like-lyrics/ttml";

export interface TimedLyricLine {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  words?: Array<{ startMs: number; endMs: number; text: string }>;
  translation?: string;
  romanization?: string;
  isBackground?: boolean;
}

export function normalizeAmllLyrics(
  result: AmllLyricResult,
  hasWordTiming: boolean
): TimedLyricLine[] {
  return result.lines.flatMap((line, index) => {
    const text = line.words.map((word) => word.word).join("");
    if (!text.trim()) return [];
    return [{
      id: `amll-${index}`,
      startMs: line.startTime,
      endMs: line.endTime,
      text,
      words: hasWordTiming
        ? line.words.map((word) => ({
            startMs: word.startTime,
            endMs: word.endTime,
            text: word.word,
          }))
        : undefined,
      translation: line.translatedLyric || undefined,
      romanization: line.romanLyric || undefined,
      isBackground: line.isBG || undefined,
    }];
  });
}
