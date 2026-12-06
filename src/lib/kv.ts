import { getCloudflareBindings } from "./cloudflare";

let lastExpiredCleanup = 0;

async function cleanupExpiredRows(DB: Awaited<ReturnType<typeof getCloudflareBindings>>["DB"]) {
  const now = Date.now();
  if (now - lastExpiredCleanup < 60_000) return;
  lastExpiredCleanup = now;
  try {
    await DB.prepare("DELETE FROM kv WHERE expires_at IS NOT NULL AND expires_at <= ?")
      .bind(now)
      .run();
  } catch (error) {
    lastExpiredCleanup = 0;
    console.error("[KV] Failed to clean expired D1 entries:", error);
  }
}

export const kv = {
  async get<T>(key: string): Promise<T | null> {
    const { DB } = await getCloudflareBindings();
    await cleanupExpiredRows(DB);
    const row = await DB.prepare("SELECT value, expires_at FROM kv WHERE key = ?")
      .bind(key)
      .first<{
      value: string;
      expires_at: number | null;
      }>();

    if (!row) return null;

    if (row.expires_at !== null && Date.now() >= row.expires_at) {
      await DB.prepare("DELETE FROM kv WHERE key = ?").bind(key).run();
      return null;
    }

    try {
      return JSON.parse(row.value) as T;
    } catch {
      return row.value as unknown as T;
    }
  },

  async set(key: string, value: any, options?: { ex?: number }): Promise<void> {
    const { DB } = await getCloudflareBindings();
    await cleanupExpiredRows(DB);
    const serialized = JSON.stringify(value);
    const expiresAt = options?.ex ? Date.now() + options.ex * 1000 : null;

    await DB.prepare(
      "INSERT INTO kv (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at"
    ).bind(key, serialized, expiresAt).run();
  },

  async del(key: string | string[]): Promise<void> {
    const { DB } = await getCloudflareBindings();
    const keys = Array.isArray(key) ? key : [key];
    if (keys.length === 0) return;
    await DB.batch(keys.map((item) => DB.prepare("DELETE FROM kv WHERE key = ?").bind(item)));
  },
};

