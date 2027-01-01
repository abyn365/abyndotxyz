import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { D1Database, D1PreparedStatement, D1Result } from "../lib/cloudflare";
import type { NextApiRequest, NextApiResponse } from "next";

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
    if (this.query.startsWith("SELECT value, expires_at FROM kv")) {
      const [key] = this.values as [string];
      return (this.database.rows.get(key) as Row | undefined) || null;
    }
    return null;
  }

  async all<Row>(): Promise<D1Result<Row>> {
    return { success: true, results: [] };
  }

  async run(): Promise<D1Result<unknown>> {
    if (this.query.startsWith("DELETE FROM kv WHERE expires_at")) {
      const [now] = this.values as [number];
      for (const [key, row] of this.database.rows) {
        if (row.expires_at !== null && row.expires_at <= now) {
          this.database.rows.delete(key);
        }
      }
      return { success: true, meta: { changes: 1 } };
    }

    if (this.query.startsWith("UPDATE kv SET value")) {
      const [value, key, previousValue, expiresAt] = this.values as [
        string,
        string,
        string,
        number | null,
        number,
      ];
      const current = this.database.rows.get(key);
      if (key === "guestbook" && this.database.injectConcurrentChange) {
        this.database.injectConcurrentChange = false;
        const entries = JSON.parse(current!.value) as Array<{
          likes?: string[];
          replies?: unknown[];
        }>;
        entries[0]!.likes = ["new-like"];
        entries[0]!.replies = [{ id: "new-reply", message: "Concurrent reply" }];
        this.database.rows.set(key, { value: JSON.stringify(entries), expires_at: null });
        return { success: true, meta: { changes: 0 } };
      }
      if (current && current.value === previousValue && current.expires_at === expiresAt) {
        this.database.rows.set(key, { value, expires_at: null });
        return { success: true, meta: { changes: 1 } };
      }
      return { success: true, meta: { changes: 0 } };
    }

    if (this.query.startsWith("INSERT INTO kv")) {
      const [key, value, expiresAt] = this.values as [string, string, number | null];
      this.database.rows.set(key, { value, expires_at: expiresAt });
      return { success: true, meta: { changes: 1 } };
    }

    if (this.query.startsWith("DELETE FROM kv WHERE key = ?")) {
      const [key] = this.values as [string];
      this.database.rows.delete(key);
      return { success: true, meta: { changes: 1 } };
    }

    return { success: true, meta: { changes: 0 } };
  }
}

class MemoryDatabase implements D1Database {
  rows = new Map<string, StoredRow>();
  injectConcurrentChange = false;

  prepare(query: string): D1PreparedStatement {
    return new MemoryStatement(this, query);
  }

  async batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]> {
    return Promise.all(statements.map((statement) => statement.run()));
  }
}

const contextKey = Symbol.for("__cloudflare-context__");
const previousContext = Object.getOwnPropertyDescriptor(globalThis, contextKey);
const originalJwtSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = "guestbook-route-test-secret";

const { generateCsrfToken } = await import("../lib/auth");
const handler = (await import("../pages/api/guestbook")).default;
const replyHandler = (await import("../pages/api/guestbook/reply")).default;
let database = new MemoryDatabase();
const originalTurnstileSecret = process.env.TURNSTILE_SECRET_KEY;

function makeRequest(
  method: string,
  body: unknown,
  csrfToken: string,
  authenticated = false
): NextApiRequest {
  return {
    method,
    body,
    headers: { "x-csrf-token": csrfToken },
    cookies: authenticated ? { visitor_session: "session-id" } : {},
  } as unknown as NextApiRequest;
}

function makeResponse() {
  let statusCode = 200;
  let body: unknown;
  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  };
  return {
    response: response as unknown as NextApiResponse,
    get status() {
      return statusCode;
    },
    get body() {
      return body as { success?: boolean; error?: string } | undefined;
    },
  };
}

async function createRequest(
  method: string,
  body: unknown,
  authenticated = false
): Promise<NextApiRequest> {
  const csrfToken = await generateCsrfToken({} as NextApiRequest);
  return makeRequest(method, body, csrfToken, authenticated);
}

beforeEach(() => {
  database = new MemoryDatabase();
  Object.defineProperty(globalThis, contextKey, {
    configurable: true,
    value: { env: { DB: database, MEDIA: { put: async () => {}, get: async () => null, delete: async () => {} } } },
  });
  database.rows.set("guestbook", {
    value: JSON.stringify([{
      id: "entry-1",
      name: "author",
      message: "Original",
      timestamp: 1,
      ownerId: "account-a",
      likes: [],
      replies: [],
    }]),
    expires_at: null,
  });
  database.rows.set("session:visitor:session-id", {
    value: JSON.stringify({
      username: "author",
      accountId: "account-a",
      isVisitor: true,
      createdAt: 1,
    }),
    expires_at: null,
  });
});

afterAll(() => {
  if (originalTurnstileSecret === undefined) {
    delete process.env.TURNSTILE_SECRET_KEY;
  } else {
    process.env.TURNSTILE_SECRET_KEY = originalTurnstileSecret;
  }
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  if (previousContext) {
    Object.defineProperty(globalThis, contextKey, previousContext);
  } else {
    Reflect.deleteProperty(globalThis, contextKey);
  }
});

describe("guestbook route authorization and edits", () => {
  test("returns validation errors for empty JSON bodies", async () => {
    const guestbookResponse = makeResponse();
    await handler(
      await createRequest("POST", null),
      guestbookResponse.response
    );
    expect(guestbookResponse.status).toBe(400);

    const replyResponse = makeResponse();
    await replyHandler(
      await createRequest("POST", null, true),
      replyResponse.response
    );
    expect(replyResponse.status).toBe(400);
  });

  test("requires CSRF and an authenticated owner for edits", async () => {
    const request = await createRequest("PATCH", { id: "entry-1", message: "Edited" });
    const csrfFailure = makeResponse();
    request.headers["x-csrf-token"] = "";
    await handler(request, csrfFailure.response);
    expect(csrfFailure.status).toBe(403);

    const anonymous = makeResponse();
    await handler(
      await createRequest("PATCH", { id: "entry-1", message: "Edited" }),
      anonymous.response
    );
    expect(anonymous.status).toBe(401);

    database.rows.set("session:visitor:session-id", {
      value: JSON.stringify({
        username: "author",
        accountId: "different-account",
        isVisitor: true,
        createdAt: 1,
      }),
      expires_at: null,
    });
    const wrongOwner = makeResponse();
    await handler(
      await createRequest("PATCH", { id: "entry-1", message: "Edited" }, true),
      wrongOwner.response
    );
    expect(wrongOwner.status).toBe(403);
    expect(JSON.parse(database.rows.get("guestbook")!.value)[0].message).toBe("Original");
  });

  test("preserves concurrent likes and replies while editing the message", async () => {
    database.injectConcurrentChange = true;
    const response = makeResponse();

    await handler(
      await createRequest("PATCH", { id: "entry-1", message: "Edited" }, true),
      response.response
    );

    expect(response.status).toBe(200);
    expect(JSON.parse(database.rows.get("guestbook")!.value)[0]).toMatchObject({
      message: "Edited",
      likes: ["new-like"],
      replies: [{ id: "new-reply", message: "Concurrent reply" }],
    });
  });

  test("rejects replies once an entry reaches the reply limit", async () => {
    const rows = JSON.parse(database.rows.get("guestbook")!.value);
    rows[0].replies = Array.from({ length: 100 }, (_, index) => ({
      id: `reply-${index}`,
      username: "author",
      message: "Existing reply",
      timestamp: index,
    }));
    database.rows.set("guestbook", {
      value: JSON.stringify(rows),
      expires_at: null,
    });
    const response = makeResponse();

    await replyHandler(
      await createRequest("POST", { messageId: "entry-1", message: "One more" }, true),
      response.response
    );

    expect(response.status).toBe(409);
    expect(JSON.parse(database.rows.get("guestbook")!.value)[0].replies).toHaveLength(100);
  });

  test("rejects new guestbook entries at capacity without evicting old entries", async () => {
    const entries = Array.from({ length: 200 }, (_, index) => ({
      id: `entry-${index}`,
      name: "guest",
      message: `Existing ${index}`,
      timestamp: index,
      likes: [],
      replies: [],
    }));
    database.rows.set("guestbook", {
      value: JSON.stringify(entries),
      expires_at: null,
    });
    process.env.TURNSTILE_SECRET_KEY = "test-turnstile-secret";
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: true }), { status: 200 })
    ) as unknown as typeof fetch;
    const response = makeResponse();

    try {
      await handler(
        await createRequest("POST", {
          name: "guest",
          message: "New entry",
          token: "verified-token",
        }),
        response.response
      );
    } finally {
      globalThis.fetch = originalFetch;
    }

    expect(response.status).toBe(409);
    expect(JSON.parse(database.rows.get("guestbook")!.value)).toEqual(entries);
  });
});
