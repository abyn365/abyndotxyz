import { describe, expect, it } from "bun:test";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../pages/api/guestbook";

describe("retired guestbook API", () => {
  it("returns 410 without serving stored guestbook content", () => {
    let status = 200;
    let body: unknown;
    const headers = new Map<string, string>();
    const response = {
      setHeader(name: string, value: string) {
        headers.set(name.toLowerCase(), value);
        return this;
      },
      status(code: number) {
        status = code;
        return this;
      },
      json(value: unknown) {
        body = value;
        return this;
      },
    } as unknown as NextApiResponse;

    handler({ method: "GET" } as NextApiRequest, response);

    expect(status).toBe(410);
    expect(headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({
      success: false,
      error: "The guestbook is no longer available.",
    });
  });
});
