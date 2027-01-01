export const MAX_PHOTO_ZOOM = 4;

export function clampPhotoZoom(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.max(1, Math.min(MAX_PHOTO_ZOOM, scale));
}

export function getPhotoPanBounds(
  imageWidth: number,
  imageHeight: number,
  imageBoxWidth: number,
  imageBoxHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  scale: number,
): { x: number; y: number } {
  if ([imageWidth, imageHeight, imageBoxWidth, imageBoxHeight, viewportWidth, viewportHeight, scale].some((value) => !Number.isFinite(value) || value <= 0)) {
    return { x: 0, y: 0 };
  }
  const fitScale = Math.min(imageBoxWidth / imageWidth, imageBoxHeight / imageHeight);
  return {
    x: Math.max(0, (imageWidth * fitScale * scale - viewportWidth) / 2),
    y: Math.max(0, (imageHeight * fitScale * scale - viewportHeight) / 2),
  };
}

export function getPhotoSwipeDirection(
  deltaX: number,
  deltaY: number,
  isZoomed: boolean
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
