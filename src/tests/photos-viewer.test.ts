import { describe, expect, test } from "bun:test";
import {
  clampPhotoZoom,
  getPhotoSwipeDirection,
  MAX_PHOTO_ZOOM,
  MIN_PHOTO_ZOOM,
} from "../lib/photo-viewer";

describe("photo viewer zoom", () => {
  test("keeps zoom within its supported range", () => {
    expect(clampPhotoZoom(MIN_PHOTO_ZOOM / 2)).toBe(MIN_PHOTO_ZOOM);
    expect(clampPhotoZoom(0.5)).toBe(0.5);
    expect(clampPhotoZoom(2.5)).toBe(2.5);
    expect(clampPhotoZoom(MAX_PHOTO_ZOOM + 1)).toBe(MAX_PHOTO_ZOOM);
    expect(clampPhotoZoom(Number.NaN)).toBe(1);
  });

  test("recognizes horizontal swipes only while the photo is fit", () => {
    expect(getPhotoSwipeDirection(-80, 8, false)).toBe("left");
    expect(getPhotoSwipeDirection(80, 8, false)).toBe("right");
    expect(getPhotoSwipeDirection(-80, 8, true)).toBeNull();
    expect(getPhotoSwipeDirection(-20, 2, false)).toBeNull();
    expect(getPhotoSwipeDirection(-80, 70, false)).toBeNull();
  });
});
