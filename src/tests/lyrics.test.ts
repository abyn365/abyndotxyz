import { describe, expect, test } from "bun:test";
import type { D1Database, D1PreparedStatement, D1Result } from "../lib/cloudflare";
import { createLegacyRequest, createLegacyResponse } from "../lib/legacy-api";
import handler from "../pages/api/lyrics";

class EmptyStatement implements D1PreparedStatement {
  bind(): D1PreparedStatement {
    return this;
  }

  async first<Row>(): Promise<Row | null> {
    return null;
  }

  async all<Row>(): Promise<D1Result<Row>> {
    return { success: true, results: [] };
  }

  async run(): Promise<D1Result<unknown>> {
    return { success: true };
  }
}

class EmptyDatabase implements D1Database {
  prepare(): D1PreparedStatement {
    return new EmptyStatement();
  }

  async batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]> {
    return Promise.all(statements.map((statement) => statement.run()));
  }
}

type FetchMock = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

async function requestLyrics(fetchMock: FetchMock) {
  const originalFetch = globalThis.fetch;
  const contextKey = Symbol.for("__cloudflare-context__");
  const previousContext = Object.getOwnPropertyDescriptor(globalThis, contextKey);
  globalThis.fetch = Object.assign(
    (input: RequestInfo | URL, init?: RequestInit) => fetchMock(input, init),
    { preconnect: originalFetch.preconnect }
  );
  Object.defineProperty(globalThis, contextKey, {
    configurable: true,
    value: {
      env: {
        DB: new EmptyDatabase(),
        MEDIA: { put: async () => {}, get: async () => null, delete: async () => {} },
      },
    },
  });

  try {
    const request = await createLegacyRequest(
      new Request("https://site.test/api/lyrics?artist=Example%20Artist&song=Example%20Song"),
      {}
    );
    const response = createLegacyResponse();
    await handler(request, response);
    return { status: response.statusCode, body: JSON.parse(String(response.body)) };
  } finally {
    globalThis.fetch = originalFetch;
    if (previousContext) {
      Object.defineProperty(globalThis, contextKey, previousContext);
    } else {
      Reflect.deleteProperty(globalThis, contextKey);
    }
  }
}

describe("lyrics provider priority", () => {
  test("falls back from AMLL to LRCLIB without requesting the removed Lyrica service", async () => {
    const requests: string[] = [];
    const result = await requestLyrics(async (input) => {
      const url = String(input);
      requests.push(url);
      if (url.includes("api.amll.dev")) {
        return Response.json({ data: { items: [] } });
      }
      if (url.includes("lrclib.net")) {
        return Response.json([{
          trackName: "Example Song",
          artistName: "Example Artist",
          duration: 180,
          syncedLyrics: "[00:01.00]Example line",
        }]);
      }
      throw new Error(`Unexpected lyrics provider request: ${url}`);
    });

    expect(result.status).toBe(200);
    expect(result.body.metadata.source).toBe("lrclib");
    expect(requests.map((url) => new URL(url).hostname)).toEqual([
      "api.amll.dev",
      "lrclib.net",
    ]);
  });

  test("stops after AMLL returns word-timed TTML", async () => {
    const requests: string[] = [];
    const result = await requestLyrics(async (input) => {
      const url = String(input);
      requests.push(url);
      if (url.includes("/search?")) {
        return Response.json({ data: { items: [{ id: "amll-track" }] } });
      }
      if (url.includes("/get?")) {
        return Response.json({
          data: {
            lyrics: `<tt><body><div><p begin="00:00:01.000" end="00:00:03.000"><span begin="00:00:01.000" end="00:00:01.500">Hello</span> <span begin="00:00:01.500" end="00:00:02.000">world</span></p></div></body></tt>`,
          },
        });
      }
      throw new Error(`Unexpected lyrics provider request: ${url}`);
    });

    expect(result.status).toBe(200);
    expect(result.body.metadata.source).toBe("amll");
    expect(result.body.hasWordTiming).toBe(true);
    expect(result.body.lines[0].words).toHaveLength(2);
    expect(requests).toHaveLength(2);
  });
});
