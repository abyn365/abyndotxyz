import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import type {
  D1Database,
  D1PreparedStatement,
  D1Result,
} from "../lib/cloudflare";
import type { NextApiRequest, NextApiResponse } from "next";

interface KvRow {
  value: string;
  expires_at: number | null;
}

class TestStatement implements D1PreparedStatement {
  private values: unknown[] = [];

  constructor(
    private readonly database: TestDatabase,
    private readonly query: string
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    this.values = values;
    return this;
  }

  async first<Row>(): Promise<Row | null> {
    if (this.query.includes("DO UPDATE SET value = kv.value RETURNING value")) {
      const [key, candidate] = this.values as [string, string];
      const current = this.database.rows.get(key);
      if (!current) {
        this.database.rows.set(key, { value: candidate, expires_at: null });
      }
      return { value: current?.value ?? candidate } as Row;
    }

    if (
      this.query.startsWith("INSERT INTO kv") &&
      this.query.includes("RETURNING value, expires_at")
    ) {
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
        value: expired ? resetValue : String(Number(current.value) + 1),
        expires_at: expired ? resetExpiry : current.expires_at,
      };
      this.database.rows.set(key, row);
      return row as Row;
    }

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

    if (this.query.startsWith("DELETE FROM kv WHERE key = ?")) {
      const [key] = this.values as [string];
      this.database.rows.delete(key);
      return { success: true, meta: { changes: 1 } };
    }

    if (this.query.startsWith("INSERT INTO kv")) {
      const [key, value, expiresAt] = this.values as [
        string,
        string,
        number | null,
      ];
      this.database.rows.set(key, { value, expires_at: expiresAt });
      return { success: true, meta: { changes: 1 } };
    }

    return { success: true, meta: { changes: 0 } };
  }
}

class TestDatabase implements D1Database {
  rows = new Map<string, KvRow>();

  prepare(query: string): D1PreparedStatement {
    return new TestStatement(this, query);
  }

  async batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]> {
    const results: D1Result<unknown>[] = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }
}

const contextKey = Symbol.for("__cloudflare-context__");
const previousContext = Object.getOwnPropertyDescriptor(globalThis, contextKey);
const environmentKeys = [
  "ADMIN_USERNAME",
  "ADMIN_PASSWORD_HASH",
  "TURNSTILE_SECRET_KEY",
  "JWT_SECRET",
  "DISCORD_WEBHOOK_URL",
] as const;
const originalEnvironment = new Map(
  environmentKeys.map((key) => [key, process.env[key]])
);
const db = new TestDatabase();
Object.defineProperty(globalThis, contextKey, {
  configurable: true,
  value: { env: { DB: db, MEDIA: { put: async () => {}, get: async () => null, delete: async () => {} } } },
});

process.env.ADMIN_USERNAME = "test-admin";
process.env.ADMIN_PASSWORD_HASH =
  "$pbkdf2-sha256$100000$aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa$bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
process.env.TURNSTILE_SECRET_KEY = "test-turnstile-secret";
process.env.JWT_SECRET = "test-csrf-secret";
process.env.DISCORD_WEBHOOK_URL = "";

const { generateCsrfToken } = await import("../lib/auth");
const adminLogin = (await import("../pages/api/auth/login")).default;
const visitorLogin = (await import("../pages/api/visitor/auth/login")).default;
const visitorRegister = (await import("../pages/api/visitor/auth/register")).default;
const originalFetch = globalThis.fetch;
let verificationCalls = 0;
let turnstileSuccess = true;

function makeRequest(
  username: string,
  ip: string,
  csrfToken: string,
  password = "wrong-password",
  bodyOverride?: unknown
): NextApiRequest {
  return {
    method: "POST",
    body:
      bodyOverride !== undefined
        ? bodyOverride
        : { username, password, token: "turnstile-token" },
    headers: { "cf-connecting-ip": ip, "x-csrf-token": csrfToken },
  } as unknown as NextApiRequest;
}

function makeResponse() {
  let statusCode = 200;
  const headers = new Map<string, string>();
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
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
      return this;
    },
  };
  return {
    response: response as unknown as NextApiResponse,
    get status() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    get body() {
      return body as { success?: boolean; error?: string } | undefined;
    },
  };
}

beforeEach(() => {
  db.rows.clear();
  verificationCalls = 0;
  turnstileSuccess = true;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (!String(input).includes("/turnstile/v0/siteverify")) {
      throw new Error("Unexpected external request in login test");
    }
    verificationCalls++;
    return new Response(JSON.stringify({ success: turnstileSuccess }), { status: 200 });
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

afterAll(() => {
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  if (previousContext) {
    Object.defineProperty(globalThis, contextKey, previousContext);
  } else {
    Reflect.deleteProperty(globalThis, contextKey);
  }
});

describe("login attempt throttling", () => {
  test("returns 429 with Retry-After after five failed admin attempts", async () => {
    const csrfToken = await generateCsrfToken({} as NextApiRequest);
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = makeResponse();
      await adminLogin(
        makeRequest("not-admin", "198.51.100.40", csrfToken),
        response.response
      );
      expect(response.status).toBe(401);
    }

    const limited = makeResponse();
    await adminLogin(
      makeRequest("not-admin", "198.51.100.40", csrfToken),
      limited.response
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(limited.body?.error).toContain("Too many login attempts");
    expect(verificationCalls).toBe(5);
  });

  test("limits visitor login attempts by IP across usernames", async () => {
    const csrfToken = await generateCsrfToken({} as NextApiRequest);
    for (let attempt = 0; attempt < 5; attempt++) {
      const response = makeResponse();
      await visitorLogin(
        makeRequest(`missing-${attempt}`, "198.51.100.41", csrfToken),
        response.response
      );
      expect(response.status).toBe(401);
    }

    const limited = makeResponse();
    await visitorLogin(
      makeRequest("another-name", "198.51.100.41", csrfToken),
      limited.response
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(limited.body?.error).toContain("Too many login attempts");
    expect(verificationCalls).toBe(5);
  });

  test("requires a verified Turnstile token and limits registration by IP", async () => {
    const csrfToken = await generateCsrfToken({} as NextApiRequest);
    turnstileSuccess = false;

    for (let attempt = 0; attempt < 5; attempt++) {
      const response = makeResponse();
      await visitorRegister(
        makeRequest("new-user", "198.51.100.42", csrfToken),
        response.response
      );
      expect(response.status).toBe(400);
      expect(response.body?.error).toContain("Security verification failed");
    }

    const limited = makeResponse();
    await visitorRegister(
      makeRequest("new-user", "198.51.100.42", csrfToken),
      limited.response
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(verificationCalls).toBe(5);
  });

  test("returns validation errors for null JSON login bodies", async () => {
    const csrfToken = await generateCsrfToken({} as NextApiRequest);
    const adminResponse = makeResponse();
    await adminLogin(
      makeRequest("test-admin", "198.51.100.44", csrfToken, "", null),
      adminResponse.response
    );
    expect(adminResponse.status).toBe(400);

    const visitorResponse = makeResponse();
    await visitorLogin(
      makeRequest("visitor", "198.51.100.45", csrfToken, "", null),
      visitorResponse.response
    );
    expect(visitorResponse.status).toBe(400);
  });

  test("allows only one of two concurrent registrations for the same username", async () => {
    const csrfToken = await generateCsrfToken({} as NextApiRequest);
    const first = makeResponse();
    const second = makeResponse();

    await Promise.all([
      visitorRegister(
        makeRequest("same-name", "198.51.100.43", csrfToken, "valid-password"),
        first.response
      ),
      visitorRegister(
        makeRequest("same-name", "198.51.100.43", csrfToken, "valid-password"),
        second.response
      ),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 400]);
    const account = JSON.parse(db.rows.get("visitor:user:same-name")!.value);
    const sessions = [...db.rows.entries()].filter(([key]) =>
      key.startsWith("session:visitor:")
    );
    expect(sessions).toHaveLength(1);
    expect(JSON.parse(sessions[0]![1].value).accountId).toBe(account.accountId);
  });
});
