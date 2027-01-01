export function createBlogAssetObjectKey(
  fileName: string,
  timestamp = Date.now(),
  uniqueId: string = crypto.randomUUID()
): string {
  const cleanName = fileName.replace(/[^a-zA-Z0-9.-]/g, "_");
  return `blog/assets/${timestamp}-${uniqueId}-${cleanName}`;
}
