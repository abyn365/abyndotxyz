import { afterEach, describe, expect, it } from "bun:test";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../pages/api/discord-profile";

const originalFetchDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "fetch"
);
const originalCachesDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "caches"
);

afterEach(() => {
  if (originalFetchDescriptor) {
    Object.defineProperty(globalThis, "fetch", originalFetchDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "fetch");
  }
  if (originalCachesDescriptor) {
    Object.defineProperty(globalThis, "caches", originalCachesDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "caches");
  }
});

function createResponse() {
  return {
    headers: {} as Record<string, string>,
    statusCode: 0,
    body: null as unknown,
    setHeader(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
    status(statusCode: number) {
      this.statusCode = statusCode;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
}

describe("discord profile API", () => {
  it("uses the edge cache instead of repeating upstream profile requests", async () => {
    const storedResponses = new Map<string, Response>();
    const edgeCache = {
      match: async (request: Request) =>
        storedResponses.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => {
        storedResponses.set(request.url, response.clone());
      },
    };
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: { default: edgeCache },
    });

    let upstreamRequests = 0;
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: async () => {
        upstreamRequests += 1;
        return new Response(
          JSON.stringify({
            user: {
              id: "877018055815868426",
              username: "abyn",
            },
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      },
    });

    const firstResponse = createResponse();
    await handler(
      { method: "GET" } as NextApiRequest,
      firstResponse as unknown as NextApiResponse
    );
    const secondResponse = createResponse();
    await handler(
      { method: "GET" } as NextApiRequest,
      secondResponse as unknown as NextApiResponse
    );

    expect(firstResponse.statusCode).toBe(200);
    expect(secondResponse.statusCode).toBe(200);
    expect(upstreamRequests).toBe(1);
    expect(secondResponse.headers["Cache-Control"]).toContain("s-maxage=86400");
  });
});
