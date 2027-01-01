import { describe, expect, test } from "bun:test";
import { getImageUploadError } from "../lib/image-upload";

describe("image upload validation", () => {
  test("accepts supported image types within the size limit", () => {
    expect(getImageUploadError({ type: "image/webp", size: 20 * 1024 * 1024 })).toBeNull();
  });

  test("rejects unsupported, empty, and oversized files", () => {
    expect(getImageUploadError({ type: "text/plain", size: 100 })).toContain("Choose");
    expect(getImageUploadError({ type: "image/png", size: 0 })).toContain("20 MB");
    expect(getImageUploadError({ type: "image/png", size: 20 * 1024 * 1024 + 1 })).toContain("20 MB");
  });
});
