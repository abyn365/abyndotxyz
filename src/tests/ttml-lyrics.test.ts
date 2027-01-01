import { describe, expect, it } from "bun:test";
import { normalizeAmllLyrics } from "../lib/ttml-lyrics";
import type { AmllLyricResult } from "@applemusic-like-lyrics/ttml";

const sample: AmllLyricResult = {
  metadata: [],
  lines: [{
    words: [
      { word: "Hello", startTime: 100, endTime: 500 },
      { word: " world", startTime: 500, endTime: 900 },
    ],
    startTime: 100,
    endTime: 900,
    translatedLyric: "A greeting",
    romanLyric: "",
    isBG: false,
    isDuet: false,
  }],
};

describe("AMLL lyric normalization", () => {
  it("preserves word timing and translation from TTML", () => {
    expect(normalizeAmllLyrics(sample, true)).toEqual([{
      id: "amll-0",
      startMs: 100,
      endMs: 900,
      text: "Hello world",
      words: [
        { startMs: 100, endMs: 500, text: "Hello" },
        { startMs: 500, endMs: 900, text: " world" },
      ],
      translation: "A greeting",
      romanization: undefined,
      isBackground: undefined,
    }]);
  });

  it("does not present line-timed lyrics as word-synchronized", () => {
    expect(normalizeAmllLyrics(sample, false)[0]?.words).toBeUndefined();
  });
});
