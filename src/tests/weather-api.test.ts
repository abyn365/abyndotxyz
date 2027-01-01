import { afterEach, describe, expect, it } from "bun:test";
import type { NextApiRequest, NextApiResponse } from "next";
import type { D1Database, D1PreparedStatement } from "../lib/cloudflare";
import handler from "../pages/api/weather";

const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
const contextKey = Symbol.for("__cloudflare-context__");
const originalContext = Object.getOwnPropertyDescriptor(globalThis, contextKey);

afterEach(() => {
  if (originalFetch) Object.defineProperty(globalThis, "fetch", originalFetch);
  else Reflect.deleteProperty(globalThis, "fetch");
  if (originalContext) Object.defineProperty(globalThis, contextKey, originalContext);
  else Reflect.deleteProperty(globalThis, contextKey);
});

function createResponse() {
  return {
    headers: {} as Record<string, string>,
    statusCode: 0,
    body: null as unknown,
    setHeader(name: string, value: string) { this.headers[name] = value; return this; },
    status(statusCode: number) { this.statusCode = statusCode; return this; },
    json(body: unknown) { this.body = body; return this; },
  };
}

function createDatabase(seed: Record<string, unknown> = {}): D1Database {
  const rows = new Map(Object.entries(seed).map(([key, value]) => [
    key,
    { value: JSON.stringify(value), expires_at: Date.now() + 60_000 },
  ]));

  return {
    prepare(query: string) {
      let params: unknown[] = [];
      const statement: D1PreparedStatement = {
        bind(...values) { params = values; return statement; },
        async first<Row>() {
          if (!query.startsWith("SELECT value, expires_at FROM kv WHERE key = ?")) return null;
          return (rows.get(String(params[0])) || null) as Row | null;
        },
        async all<Row>() { return { success: true, results: [] as Row[] }; },
        async run() {
          if (query.startsWith("DELETE FROM kv WHERE key = ?")) rows.delete(String(params[0]));
          return { success: true, meta: { changes: 0 } };
        },
      };
      return statement;
    },
    async batch() { return []; },
  };
}

describe("weather API", () => {
  it("requests and returns daily sun timing and today's hourly visibility", async () => {
    Object.defineProperty(globalThis, contextKey, {
      configurable: true,
      value: { env: { DB: createDatabase(), MEDIA: {} } },
    });
    let requestUrl = "";
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: async (input: string | URL | Request) => {
        requestUrl = String(input);
        return {
          ok: true,
          json: async () => ({
            current: {
              time: "2027-01-02T03:00",
              temperature_2m: 26.4,
              apparent_temperature: 29.1,
              is_day: 0,
              weather_code: 2,
            },
            daily: {
              time: ["2027-01-02"],
              sunrise: ["2027-01-02T05:30"],
              sunset: ["2027-01-02T18:10"],
              daylight_duration: [45_600],
              sunshine_duration: [30_000],
            },
            hourly: {
              time: ["2027-01-02T00:00", "2027-01-02T01:00", "2027-01-03T00:00"],
              temperature_2m: [25, 24, 26],
              visibility: [18_000, 20_000, 12_000],
            },
          }),
        };
      },
    });

    const response = createResponse();
    await handler(
      { method: "GET" } as NextApiRequest,
      response as unknown as NextApiResponse
    );

    const url = new URL(requestUrl);
    expect(url.searchParams.get("daily")).toBe("sunrise,sunset,daylight_duration,sunshine_duration");
    expect(url.searchParams.get("hourly")).toBe("temperature_2m,visibility");
    expect(response.statusCode).toBe(200);
    expect(response.body).toMatchObject({
      sunrise: "2027-01-02T05:30",
      sunset: "2027-01-02T18:10",
      daylightDuration: 45_600,
      sunshineDuration: 30_000,
      hourly: [
        { hour: 0, temperature: 25, visibility: 18_000 },
        { hour: 1, temperature: 24, visibility: 20_000 },
      ],
    });
  });

  it("serves a recent saved forecast when Open-Meteo is unavailable", async () => {
    const staleWeather = {
      time: "2027-01-02T00:00",
      temperature: 26,
      feelsLike: 30,
      weatherCode: 3,
      weatherDescription: "Overcast",
      isDay: false,
      city: "Yogyakarta",
      country: "Indonesia",
      timezone: "Asia/Jakarta",
      locationUpdatedAt: "2027-01-01T00:00:00.000Z",
    };
    const database = createDatabase({
      "weather:stale:-7.8014:110.3647:asia/jakarta": staleWeather,
    });
    Object.defineProperty(globalThis, contextKey, {
      configurable: true,
      value: { env: { DB: database, MEDIA: {} } },
    });
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      value: async () => { throw new Error("Open-Meteo is unreachable"); },
    });

    const response = createResponse();
    await handler(
      { method: "GET" } as NextApiRequest,
      response as unknown as NextApiResponse
    );

    expect(response.statusCode).toBe(200);
    expect(response.headers["x-cache"]).toBe("STALE");
    expect(response.body).toEqual(staleWeather);
  });
});
