import { getCloudflareBindings } from "./cloudflare";

export async function uploadFile(
  path: string,
  content: Buffer | ArrayBuffer | string | Blob,
  contentType?: string
): Promise<string> {
  const { MEDIA } = await getCloudflareBindings();
  await MEDIA.put(path, content, {
    httpMetadata: contentType ? { contentType } : undefined,
  });
  return getFileUrl(path);
}

export function getFileUrl(path: string): string {
  const baseUrl =
    process.env.MEDIA_PUBLIC_BASE_URL || "https://diri.pp.ua/api/media";
  const base = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return `${base}/${encodedPath}`;
}

export function isPublicMediaKey(parts: string[]): boolean {
  if (
    parts.some((part) => !part || part === "." || part === ".." || part.includes("\0") || part.includes("\\"))
  ) {
    return false;
  }
  return (
    (parts[0] === "blog" && parts[1] === "assets" && parts.length >= 3) ||
    (parts[0] === "misc" && parts.length === 2)
  );
}

export function migrateLegacyR2Url(value: string): string {
  try {
    const url = new URL(value);
    if (!url.hostname.endsWith(".r2.cloudflarestorage.com")) return value;
    const keyParts = url.pathname.split("/").filter(Boolean);
    while (keyParts[0] === "mine") keyParts.shift();
    const key = keyParts.join("/");
    return key.startsWith("blog/assets/") ? getFileUrl(key) : value;
  } catch {
    return value;
  }
}

export function migrateLegacyR2Urls(value: string): string {
  return value.replace(/https?:\/\/[^\s"'<>()[\]]+/g, migrateLegacyR2Url);
}
