import { describe, expect, it } from "bun:test";
import { normalizeBlogTranslations } from "../lib/blog";

describe("blog translations", () => {
  it("keeps trimmed Indonesian fields and ignores empty fields", () => {
    expect(normalizeBlogTranslations({
      id: { title: " Judul ", description: " ", content: " Isi tulisan " },
    })).toEqual({ id: { title: "Judul", content: "Isi tulisan" } });
  });

  it("rejects malformed translation data", () => {
    expect(() => normalizeBlogTranslations({ id: { content: 42 } })).toThrow(
      "Indonesian content must be text."
    );
  });
});
