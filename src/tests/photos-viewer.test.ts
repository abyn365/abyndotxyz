import { describe, expect, test } from "bun:test";
import { clampPhotoZoom, getPhotoSwipeDirection, MAX_PHOTO_ZOOM } from "../lib/photo-viewer";

describe("photo viewer zoom", () => {
  test("keeps zoom within its supported range", () => {
    expect(clampPhotoZoom(0.5)).toBe(1);
    expect(clampPhotoZoom(2.5)).toBe(2.5);
    expect(clampPhotoZoom(MAX_PHOTO_ZOOM + 1)).toBe(MAX_PHOTO_ZOOM);
    expect(clampPhotoZoom(Number.NaN)).toBe(1);
  });
});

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
