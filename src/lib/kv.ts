import { getCloudflareBindings } from "./cloudflare";

let lastExpiredCleanup = 0;

async function cleanupExpiredRows(DB: Awaited<ReturnType<typeof getCloudflareBindings>>["DB"]) {
  const now = Date.now();
  if (now - lastExpiredCleanup < 60_000) return;
  lastExpiredCleanup = now;
  try {
    await DB.prepare(
      "DELETE FROM kv WHERE key IN (SELECT key FROM kv WHERE expires_at IS NOT NULL AND expires_at <= ? LIMIT 100)"
    )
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

  async set<T>(key: string, value: T, options?: { ex?: number }): Promise<void> {
    const { DB } = await getCloudflareBindings();
    await cleanupExpiredRows(DB);
    const serialized = JSON.stringify(value);
    const expiresAt = options?.ex ? Date.now() + options.ex * 1000 : null;

    await DB.prepare(
      "INSERT INTO kv (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at"
    ).bind(key, serialized, expiresAt).run();
  },

  async getOrSet<T>(key: string, createValue: () => T): Promise<T> {
    const { DB } = await getCloudflareBindings();
    await cleanupExpiredRows(DB);
    const row = await DB.prepare(
      "INSERT INTO kv (key, value, expires_at) VALUES (?, ?, NULL) ON CONFLICT(key) DO UPDATE SET value = kv.value RETURNING value"
    ).bind(key, JSON.stringify(createValue())).first<{ value: string }>();
    if (!row) throw new Error("Failed to initialize KV value");
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return row.value as unknown as T;
    }
  },

  async increment(
    key: string,
    windowSeconds: number
  ): Promise<{ value: number; expiresAt: number }> {
    const { DB } = await getCloudflareBindings();
    const now = Date.now();
    const expiresAt = now + windowSeconds * 1000;
    const row = await DB.prepare(
      "INSERT INTO kv (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = CASE WHEN kv.expires_at IS NULL OR kv.expires_at <= ? THEN ? ELSE CAST(CAST(kv.value AS INTEGER) + 1 AS TEXT) END, expires_at = CASE WHEN kv.expires_at IS NULL OR kv.expires_at <= ? THEN ? ELSE kv.expires_at END RETURNING value, expires_at"
    ).bind(key, "1", expiresAt, now, "1", now, expiresAt).first<{
      value: string;
      expires_at: number;
    }>();
    if (!row) throw new Error("Failed to increment KV counter");
    return { value: Number(row.value), expiresAt: row.expires_at };
  },

  async update<T>(key: string, update: (current: T) => T, initial: T): Promise<T> {
    const { DB } = await getCloudflareBindings();

    while (true) {
      const now = Date.now();
      const row = await DB.prepare("SELECT value, expires_at FROM kv WHERE key = ?")
        .bind(key)
        .first<{ value: string; expires_at: number | null }>();

      if (row && (row.expires_at === null || row.expires_at > now)) {
        const current = JSON.parse(row.value) as T;
        const next = update(current);
        const result = await DB.prepare(
          "UPDATE kv SET value = ?, expires_at = NULL WHERE key = ? AND value = ? AND expires_at IS ? AND (expires_at IS NULL OR expires_at > ?)"
        ).bind(JSON.stringify(next), key, row.value, row.expires_at, now).run();

        if (result.meta?.changes === 1) return next;
        continue;
      }

      const next = update(initial);
      const result = await DB.prepare(
        "INSERT INTO kv (key, value, expires_at) VALUES (?, ?, NULL) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = NULL WHERE kv.expires_at IS NOT NULL AND kv.expires_at <= ?"
      ).bind(key, JSON.stringify(next), now).run();

      if (result.meta?.changes === 1) return next;
    }
  },

  async del(key: string | string[]): Promise<void> {
    const { DB } = await getCloudflareBindings();
    const keys = Array.isArray(key) ? key : [key];
    if (keys.length === 0) return;
    await DB.batch(keys.map((item) => DB.prepare("DELETE FROM kv WHERE key = ?").bind(item)));
  },
};

