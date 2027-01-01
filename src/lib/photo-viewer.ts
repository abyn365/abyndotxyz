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
