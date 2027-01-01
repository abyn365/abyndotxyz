export function createMiscObjectKey(
  fileName: string,
  timestamp = Date.now(),
  uniqueId = crypto.randomUUID(),
): string {
  const basename = fileName.split(/[\\/]/).pop()?.normalize("NFKC") ?? "";
  const safeName = basename.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return `misc/${timestamp}-${uniqueId}-${safeName || "file"}`;
}
