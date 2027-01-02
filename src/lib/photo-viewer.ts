export const MIN_PHOTO_ZOOM = 0.1;
export const MAX_PHOTO_ZOOM = 4;

export function clampPhotoZoom(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.max(MIN_PHOTO_ZOOM, Math.min(MAX_PHOTO_ZOOM, scale));
}

export function getPhotoSwipeDirection(
  deltaX: number,
  deltaY: number,
  isZoomed: boolean,
): "left" | "right" | null {
  if (
    isZoomed ||
    Math.abs(deltaX) < 48 ||
    Math.abs(deltaX) < Math.abs(deltaY) * 1.25
  ) {
    return null;
  }
  return deltaX < 0 ? "left" : "right";
}
