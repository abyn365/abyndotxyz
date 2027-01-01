import { describe, expect, it } from "bun:test";
import { slugifyAlbum } from "../lib/photos";

describe("photo album slugs", () => {
  it("normalizes names into stable URL path segments", () => {
    expect(slugifyAlbum("Yogyakarta, 2026!")).toBe("yogyakarta-2026");
    expect(slugifyAlbum("Café del Mar")).toBe("cafe-del-mar");
    expect(slugifyAlbum("東京")).toBe("");
  });
});
