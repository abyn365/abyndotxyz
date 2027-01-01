import { describe, expect, it } from "bun:test";
import { matchYouTubeMusicTrack } from "../lib/music-matching";
import type { YouTubeMusicTrack } from "../lib/paxsenix";

const track = (
  videoId: string,
  title: string,
  artist: string
): YouTubeMusicTrack => ({
  videoId,
  title,
  artist,
  thumbnail: "https://images.example/cover.jpg",
  duration: "3:20",
  isExplicit: false,
});

describe("Discord music matching", () => {
  it("chooses a matching title and artist despite harmless suffixes", () => {
    expect(
      matchYouTubeMusicTrack("Song Name", "Artist", [
        track("abcdefghijk", "Song Name (Official Audio)", "Artist - Topic"),
        track("lmnopqrstuv", "Song Name", "Different Artist"),
      ])?.videoId
    ).toBe("abcdefghijk");
  });

  it("rejects unrelated and ambiguous results instead of starting the wrong track", () => {
    expect(
      matchYouTubeMusicTrack("Song Name", "Artist", [
        track("abcdefghijk", "Song Name", "Different Artist"),
      ])
    ).toBeNull();
    expect(
      matchYouTubeMusicTrack("Song Name", "Artist", [
        track("abcdefghijk", "Song Name", "Artist"),
        track("lmnopqrstuv", "Song Name", "Artist"),
      ])
    ).toBeNull();
  });
});
