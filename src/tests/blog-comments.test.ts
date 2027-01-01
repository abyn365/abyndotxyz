import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type {
  D1Database,
  D1PreparedStatement,
  D1Result,
} from "../lib/cloudflare";
import type { BlogComment } from "../lib/blog";

interface StoredRow {
  value: string;
  expires_at: number | null;
}

class MemoryStatement implements D1PreparedStatement {
  private values: unknown[] = [];

  constructor(
    private readonly rows: Map<string, StoredRow>,
    private readonly query: string
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    this.values = values;
    return this;
  }

  async first<Row>(): Promise<Row | null> {
    if (this.query.startsWith("SELECT value, expires_at FROM kv")) {
      const [key] = this.values as [string];
      return (this.rows.get(key) as Row | undefined) ?? null;
    }
    return null;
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
      const current = this.rows.get(key);
      if (current?.value === previousValue && current.expires_at === expiresAt) {
        this.rows.set(key, { value, expires_at: null });
        return { success: true, meta: { changes: 1 } };
      }
    }
    return { success: true, meta: { changes: 0 } };
  }
}

class MemoryDatabase implements D1Database {
  rows = new Map<string, StoredRow>();

  prepare(query: string): D1PreparedStatement {
    return new MemoryStatement(this.rows, query);
  }

  async batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]> {
    return Promise.all(statements.map((statement) => statement.run()));
  }
}

const contextKey = Symbol.for("__cloudflare-context__");
const previousContext = Object.getOwnPropertyDescriptor(globalThis, contextKey);
const database = new MemoryDatabase();
Object.defineProperty(globalThis, contextKey, {
  configurable: true,
  value: { env: { DB: database, MEDIA: { put: async () => {}, get: async () => null, delete: async () => {} } } },
});

const { addComment } = await import("../lib/blog");

beforeEach(() => {
  database.rows.clear();
  Object.defineProperty(globalThis, contextKey, {
    configurable: true,
    value: { env: { DB: database, MEDIA: { put: async () => {}, get: async () => null, delete: async () => {} } } },
  });
});

afterAll(() => {
  if (previousContext) {
    Object.defineProperty(globalThis, contextKey, previousContext);
  } else {
    Reflect.deleteProperty(globalThis, contextKey);
  }
});

describe("blog comment capacity", () => {
  test("rejects comments at capacity without evicting older comments", async () => {
    const existing: BlogComment[] = Array.from({ length: 500 }, (_, index) => ({
      id: `comment-${index}`,
      username: "author",
      content: `Existing ${index}`,
      createdAt: index,
    }));
    database.rows.set("blog:comments:post", {
      value: JSON.stringify(existing),
      expires_at: null,
    });

    expect(await addComment("post", "new-author", "New comment")).toBeNull();
    expect(
      JSON.parse(database.rows.get("blog:comments:post")!.value)
    ).toEqual(existing);
  });
});
