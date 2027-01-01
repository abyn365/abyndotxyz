import type { NextApiRequest, NextApiResponse } from "next";

export type LegacyHandler = (
  request: NextApiRequest,
  response: NextApiResponse
) => void | Promise<void>;

export interface LegacyResponse extends NextApiResponse {
  headers: Headers;
  body: BodyInit | null;
}

export async function createLegacyRequest(
  request: Request,
  routeParams: Record<string, string | string[]>,
  clientIp?: string
): Promise<NextApiRequest> {
  const url = new URL(request.url);
  const query: NextApiRequest["query"] = {};

  for (const [key, value] of url.searchParams) {
    const previous = query[key];
    query[key] = previous === undefined
      ? value
      : Array.isArray(previous)
        ? [...previous, value]
        : [previous, value];
  }

  Object.assign(query, routeParams);

  const headers: NextApiRequest["headers"] = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  if (clientIp && !headers["cf-connecting-ip"]) {
    headers["cf-connecting-ip"] = clientIp;
  }

  return {
    method: request.method,
    url: `${url.pathname}${url.search}`,
    query,
    headers,
    cookies: {},
    body: await readBody(request),
  };
}

function readBody(request: Request): Promise<unknown> | unknown {
  if (request.method === "GET" || request.method === "HEAD" || !request.body) {
    return undefined;
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return request.json();
  }
  if (contentType.includes("application/x-www-form-urlencoded")) {
    return request.formData().then((data) => Object.fromEntries(data));
  }
  if (contentType.includes("multipart/form-data")) {
    return request.formData().then((data) => Object.fromEntries(data));
  }
  return request.text();
}

export function createLegacyResponse(): LegacyResponse {
  const response: LegacyResponse = {
    statusCode: 200,
    headers: new Headers(),
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      if (Array.isArray(value)) {
        this.headers.delete(name);
        for (const item of value) this.headers.append(name, item);
      } else {
        this.headers.set(name, value);
      }
      return this;
    },
    json(value) {
      this.headers.set("Content-Type", "application/json; charset=utf-8");
      this.body = JSON.stringify(value);
      return this;
    },
    send(value) {
      this.body = toBody(value);
      return this;
    },
    end(value) {
      this.body = toBody(value);
      return this;
    },
    async revalidate() {},
  };

  return response;
}

function toBody(value: unknown): BodyInit | null {
  if (value === undefined || value === null) return null;
  if (
    typeof value === "string" ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof Blob ||
    value instanceof FormData ||
    value instanceof URLSearchParams ||
    value instanceof ReadableStream
  ) {
    return value as BodyInit;
  }
  return JSON.stringify(value);
}

export function toWebResponse(response: LegacyResponse): Response {
  return new Response(response.body, {
    status: response.statusCode,
    headers: response.headers,
  });
}
