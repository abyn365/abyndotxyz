import { describe, expect, it } from "bun:test";
import { getDiscordPlaybackPosition } from "../lib/music-sync";

describe("Discord music playback position", () => {
  it("uses the activity start timestamp and stays within the track duration", () => {
    expect(getDiscordPlaybackPosition(10_000, 42_500, 60)).toBe(32.5);
    expect(getDiscordPlaybackPosition(10_000, 90_000, 60)).toBe(59);
  });

  it("does not derive an offset from missing or future timestamps", () => {
    expect(getDiscordPlaybackPosition(undefined, 42_500)).toBeNull();
    expect(getDiscordPlaybackPosition(50_000, 42_500)).toBeNull();
  });
});
