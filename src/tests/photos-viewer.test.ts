import { describe, expect, test } from "bun:test";
import { getPhotoSwipeDirection } from "../lib/photo-viewer";

describe("photo viewer swipe detection", () => {
  test("maps horizontal gestures to the matching direction", () => {
    expect(getPhotoSwipeDirection(-80, 8, false)).toBe("left");
    expect(getPhotoSwipeDirection(80, -8, false)).toBe("right");
  });

  test("ignores short, mostly vertical, and zoomed gestures", () => {
    expect(getPhotoSwipeDirection(-40, 0, false)).toBeNull();
    expect(getPhotoSwipeDirection(-80, 70, false)).toBeNull();
    expect(getPhotoSwipeDirection(-120, 0, true)).toBeNull();
  });
});
