import { afterEach, describe, expect, it } from "bun:test";
import {
  parsePaxsenixMusicSearch,
  searchPaxsenixMusic,
} from "../lib/paxsenix";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("PaxSenix music search", () => {
  it("normalizes valid tracks and skips unsafe or incomplete results", () => {
    expect(
      parsePaxsenixMusicSearch({
        ok: true,
        result: [
          {
            videoId: "IRvcotj2w6k",
            title: " Track ",
            author: " Artist ",
            thumbnail: "https://images.example/track.jpg",
            duration: "3:20",
            isExplicit: false,
          },
          {
            videoId: "invalid",
            title: "Bad ID",
            author: "Artist",
            thumbnail: "https://images.example/bad.jpg",
            duration: "1:00",
          },
          {
            videoId: "abcdefghijk",
            title: "Unsafe image",
            author: "Artist",
            thumbnail: "javascript:alert(1)",
            duration: "1:00",
          },
        ],
      })
    ).toEqual([
      {
        videoId: "IRvcotj2w6k",
        title: "Track",
        artist: "Artist",
        thumbnail: "https://images.example/track.jpg",
        duration: "3:20",
        isExplicit: false,
      },
    ]);
  });

  it("calls the documented search endpoint with a server-side bearer key", async () => {
    let requestUrl = "";
    let authorization = "";
    globalThis.fetch = (async (input, init) => {
      requestUrl = String(input);
      authorization = new Headers(init?.headers).get("Authorization") || "";
      return new Response(
        JSON.stringify({
          ok: true,
          result: [
            {
              videoId: "IRvcotj2w6k",
              title: "Track",
              author: "Artist",
              thumbnail: "https://images.example/track.jpg",
              duration: "3:20",
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    await expect(searchPaxsenixMusic("Track Artist", "test-token")).resolves
      .toHaveLength(1);
    expect(requestUrl).toBe(
      "https://api.paxsenix.org/yt-music/search?q=Track+Artist"
    );
    expect(authorization).toBe("Bearer test-token");
  });
});
