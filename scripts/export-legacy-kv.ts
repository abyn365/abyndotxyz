import { Database } from "bun:sqlite";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";

const sourcePath = path.resolve(Bun.argv[2] || "kv.sqlite");
const outputPath = path.resolve(Bun.argv[3] || "legacy-kv-import.sql");

if (!existsSync(sourcePath)) {
  throw new Error(`Legacy SQLite file not found: ${sourcePath}`);
}

if (existsSync(outputPath)) {
  throw new Error(`Refusing to overwrite existing export: ${outputPath}`);
}

const db = new Database(sourcePath, { readonly: true });
const rows = db
  .query(
    "SELECT key, value, expires_at FROM kv WHERE expires_at IS NULL OR expires_at > ?"
  )
  .all(Date.now()) as { key: string; value: string; expires_at: number | null }[];
db.close();

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
const statements = rows.map(
  ({ key, value, expires_at }) =>
    `INSERT INTO kv (key, value, expires_at) VALUES (${quote(key)}, ${quote(value)}, ${
      expires_at === null ? "NULL" : expires_at
    }) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at;`
);

writeFileSync(outputPath, `${statements.join("\n")}\n`, { flag: "wx", mode: 0o600 });
console.log(`Exported ${rows.length} records to ${outputPath}. Treat this file as sensitive.`);
