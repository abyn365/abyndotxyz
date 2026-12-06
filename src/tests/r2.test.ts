import { describe, expect, test } from "bun:test";
import { migrateLegacyR2Url, migrateLegacyR2Urls } from "../lib/r2";

describe("legacy R2 asset URLs", () => {
  test("routes old signed R2 object URLs through the Worker", () => {
    expect(
      migrateLegacyR2Url(
        "https://mine.b4163d85404431b4253839680b29976c.r2.cloudflarestorage.com/blog/assets/cover.png?signature=hidden"
      )
    ).toBe("https://diri.pp.ua/api/media/blog/assets/cover.png");
    expect(
      migrateLegacyR2Url(
        "https://b4163d85404431b4253839680b29976c.r2.cloudflarestorage.com/mine/mine/blog/assets/cover.png?signature=hidden"
      )
    ).toBe("https://diri.pp.ua/api/media/blog/assets/cover.png");
  });

  test("leaves unrelated URLs untouched", () => {
    expect(migrateLegacyR2Url("https://images.example.com/cover.png")).toBe(
      "https://images.example.com/cover.png"
    );
    expect(
      migrateLegacyR2Urls("See https://images.example.com/cover.png")
    ).toBe("See https://images.example.com/cover.png");
  });
});
