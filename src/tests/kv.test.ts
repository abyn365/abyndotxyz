import { describe, expect, test } from "bun:test";
import type { D1Database, D1PreparedStatement, D1Result } from "../lib/cloudflare";
import { kv } from "../lib/kv";

interface StoredRow {
  value: string;
  expires_at: number | null;
}

class MemoryStatement implements D1PreparedStatement {
  private values: unknown[] = [];

  constructor(
    private readonly database: MemoryDatabase,
    private readonly query: string
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    this.values = values;
    return this;
  }

  async first<Row>(): Promise<Row | null> {
    if (this.query.startsWith("INSERT INTO kv") && this.query.includes("RETURNING value, expires_at")) {
      const [key, , , now, resetValue, , resetExpiry] = this.values as [
        string,
        string,
        number,
        number,
        string,
        number,
        number,
      ];
      const current = this.database.rows.get(key);
      const expired = !current || current.expires_at === null || current.expires_at <= now;
      const row = {
        value: expired
          ? resetValue
          : String(Number(current.value) + 1),
        expires_at: expired ? resetExpiry : current.expires_at,
      };
      this.database.rows.set(key, row);
      return row as Row;
    }

    if (this.query.includes("DO UPDATE SET value = kv.value RETURNING value")) {
      const [key, candidate] = this.values as [string, string];
      const current = this.database.rows.get(key);
      if (!current) this.database.rows.set(key, { value: candidate, expires_at: null });
      return { value: current?.value ?? candidate } as Row;
    }

    const [key] = this.values as [string];
    const row = this.database.rows.get(key);
    return row ? ({ ...row } as Row) : null;
  }

  async all<Row>(): Promise<D1Result<Row>> {
    return { success: true, results: [] };
  }

  async run(): Promise<D1Result<unknown>> {
    if (this.query.startsWith("UPDATE kv SET value")) {
      const [value, key, previousValue, expiresAt] = this.values as [
        string,
        string,
        string,
        number | null,
        number,
      ];
      const current = this.database.rows.get(key);
      if (current && current.value === previousValue && current.expires_at === expiresAt) {
        this.database.rows.set(key, { value, expires_at: null });
        return { success: true, meta: { changes: 1 } };
      }
      return { success: true, meta: { changes: 0 } };
    }

    if (this.query.startsWith("INSERT INTO kv")) {
      const [key, value, now] = this.values as [string, string, number];
      const current = this.database.rows.get(key);
      if (!current) {
        this.database.rows.set(key, { value, expires_at: null });
        return { success: true, meta: { changes: 1 } };
      }
      if (current.expires_at !== null && current.expires_at <= now) {
        this.database.rows.set(key, { value, expires_at: null });
        return { success: true, meta: { changes: 1 } };
      }
    }

    return { success: true, meta: { changes: 0 } };
  }
}

class MemoryDatabase implements D1Database {
  rows = new Map<string, StoredRow>();

  prepare(query: string): D1PreparedStatement {
    return new MemoryStatement(this, query);
  }

  async batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]> {
    return Promise.all(statements.map((statement) => statement.run()));
  }
}

describe("atomic KV updates", () => {
  test("keeps the first concurrent get-or-set value", async () => {
    const key = Symbol.for("__cloudflare-context__");
    const previousContext = Object.getOwnPropertyDescriptor(globalThis, key);
    const DB = new MemoryDatabase();
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: { env: { DB, MEDIA: { put: async () => {}, get: async () => null, delete: async () => {} } } },
    });

    try {
      const values = await Promise.all([
        kv.getOrSet("csrf-secret", () => "first"),
        kv.getOrSet("csrf-secret", () => "second"),
      ]);
      expect(values[0]).toBe(values[1]);
      expect(await kv.get<string>("csrf-secret")).toBe(values[0]);
    } finally {
      if (previousContext) {
        Object.defineProperty(globalThis, key, previousContext);
      } else {
        Reflect.deleteProperty(globalThis, key);
      }
    }
  });

  test("increments login counters atomically with a fixed expiry", async () => {
    const key = Symbol.for("__cloudflare-context__");
    const previousContext = Object.getOwnPropertyDescriptor(globalThis, key);
    const DB = new MemoryDatabase();
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: { env: { DB, MEDIA: { put: async () => {}, get: async () => null, delete: async () => {} } } },
    });

    try {
      const results = await Promise.all(
        Array.from({ length: 10 }, () => kv.increment("login-attempts", 3600))
      );
      expect(results.map((result) => result.value).sort((a, b) => a - b)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
      ]);
      expect(new Set(results.map((result) => result.expiresAt)).size).toBe(1);
      expect(await kv.get<number>("login-attempts")).toBe(10);
    } finally {
      if (previousContext) {
        Object.defineProperty(globalThis, key, previousContext);
      } else {
        Reflect.deleteProperty(globalThis, key);
      }
    }
  });

  test("preserves concurrent array appends", async () => {
    const key = Symbol.for("__cloudflare-context__");
    const previousContext = Object.getOwnPropertyDescriptor(globalThis, key);
    const DB = new MemoryDatabase();
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: { env: { DB, MEDIA: { put: async () => {}, get: async () => null, delete: async () => {} } } },
    });

    try {
      await Promise.all(
        ["first", "second"].map((item) =>
          kv.update<string[]>("concurrent", (current) => [...current, item], [])
        )
      );

      const value = await kv.get<string[]>("concurrent");
      expect(value).toHaveLength(2);
      expect(value).toContain("first");
      expect(value).toContain("second");
    } finally {
      if (previousContext) {
        Object.defineProperty(globalThis, key, previousContext);
      } else {
        Reflect.deleteProperty(globalThis, key);
      }
    }
  });
});
