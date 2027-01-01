export const IMAGE_UPLOAD_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif";
const allowedTypes = new Set(IMAGE_UPLOAD_ACCEPT.split(","));
const maxImageUploadBytes = 20 * 1024 * 1024;

export function getImageUploadError(file: { type: string; size: number }): string | null {
  if (!allowedTypes.has(file.type)) return "Choose a JPEG, PNG, WebP, GIF, or AVIF image.";
  if (!file.size || file.size > maxImageUploadBytes) return "Images must be 20 MB or smaller.";
  return null;
}
