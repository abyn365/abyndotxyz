import { describe, expect, test } from "bun:test";
import { createBlogAssetObjectKey } from "../lib/blog-upload";

describe("blog asset object keys", () => {
  test("distinguishes matching names uploaded at the same time", () => {
    const first = createBlogAssetObjectKey("image one.png", 1700000000000, "upload-a");
    const second = createBlogAssetObjectKey("image one.png", 1700000000000, "upload-b");

    expect(first).not.toBe(second);
    expect(first).toBe("blog/assets/1700000000000-upload-a-image_one.png");
  });
});
