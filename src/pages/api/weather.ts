import type { NextApiRequest, NextApiResponse } from "next";
import { kv } from "../../lib/kv";
import { getCurrentLocation } from "../../lib/location";

const CACHE_TTL_SECONDS = 60 * 10; // 10 minutes
const STALE_TTL_SECONDS = 60 * 60 * 6;
const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";

type Location = Awaited<ReturnType<typeof getCurrentLocation>>;

type OpenMeteoCurrent = {
  time: string;
  temperature_2m: number;
  apparent_temperature: number;
  is_day: number;
  weather_code: number;
};

type OpenMeteoResponse = {
  current?: OpenMeteoCurrent;
  daily?: {
    time?: string[];
    sunrise?: string[];
    sunset?: string[];
    daylight_duration?: number[];
    sunshine_duration?: number[];
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    visibility?: number[];
  };
};

type WeatherData = {
  time: string;
  temperature: number;
  feelsLike: number;
  weatherCode: number;
  weatherDescription: string;
  isDay: boolean;
  city: string;
  country: string;
  timezone: string;
  locationUpdatedAt: string;
  sunrise?: string;
  sunset?: string;
  daylightDuration?: number;
  sunshineDuration?: number;
  hourly?: Array<{ hour: number; temperature: number; visibility: number }>;
};

const WEATHER_DESCRIPTIONS: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Foggy",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

const getWeatherDescription = (code: number): string => {
  return WEATHER_DESCRIPTIONS[code] ?? "Unknown";
};

const buildForecastUrl = (location: Location) => {
  const url = new URL(OPEN_METEO_URL);
  url.searchParams.set("latitude", String(location.latitude));
  url.searchParams.set("longitude", String(location.longitude));
  url.searchParams.set(
    "current",
    "temperature_2m,apparent_temperature,is_day,weather_code"
  );
  url.searchParams.set(
    "daily",
    "sunrise,sunset,daylight_duration,sunshine_duration"
  );
  url.searchParams.set("hourly", "temperature_2m,visibility");
  url.searchParams.set("temperature_unit", "celsius");
  url.searchParams.set("timezone", location.timezone);
  return url.toString();
};

const createWeatherData = (
  current: OpenMeteoCurrent,
  location: Location,
  forecast: Pick<OpenMeteoResponse, "daily" | "hourly">
): WeatherData => {
  const date = current.time.slice(0, 10);
  const dailyIndex = forecast.daily?.time?.indexOf(date) ?? -1;
  const sunrise = dailyIndex >= 0 ? forecast.daily?.sunrise?.[dailyIndex] : undefined;
  const sunset = dailyIndex >= 0 ? forecast.daily?.sunset?.[dailyIndex] : undefined;
  const daylightDuration = dailyIndex >= 0 ? forecast.daily?.daylight_duration?.[dailyIndex] : undefined;
  const sunshineDuration = dailyIndex >= 0 ? forecast.daily?.sunshine_duration?.[dailyIndex] : undefined;
  const hourly = forecast.hourly?.time?.flatMap((time, index) => {
    if (!time.startsWith(date)) return [];
    const hour = Number(time.slice(11, 13));
    const temperature = forecast.hourly?.temperature_2m?.[index];
    const visibility = forecast.hourly?.visibility?.[index];
    if (
      !Number.isInteger(hour) || hour < 0 || hour > 23 ||
      typeof temperature !== "number" || !Number.isFinite(temperature) ||
      typeof visibility !== "number" || !Number.isFinite(visibility)
    ) return [];
    return [{ hour, temperature, visibility }];
  });
  const result: WeatherData = {
    time: current.time,
    temperature: Math.round(current.temperature_2m),
    feelsLike: Math.round(current.apparent_temperature),
    weatherCode: current.weather_code,
    weatherDescription: getWeatherDescription(current.weather_code),
    isDay: current.is_day === 1,
    city: location.city,
    country: location.country,
    timezone: location.timezone,
    locationUpdatedAt: location.timestamp === "2026-01-01T00:00:00.000Z"
      ? new Date().toISOString()
      : location.timestamp,
  };

  if (typeof sunrise === "string") result.sunrise = sunrise;
  if (typeof sunset === "string") result.sunset = sunset;
  if (typeof daylightDuration === "number" && Number.isFinite(daylightDuration) && daylightDuration > 0) {
    result.daylightDuration = daylightDuration;
  }
  if (typeof sunshineDuration === "number" && Number.isFinite(sunshineDuration) && sunshineDuration >= 0) {
    result.sunshineDuration = sunshineDuration;
  }
  if (hourly?.length) result.hourly = hourly;
  return result;
};

const fetchWeather = async (location: Location): Promise<WeatherData> => {
  const response = await fetch(buildForecastUrl(location), {
    signal: AbortSignal.timeout(6000),
  });

  if (!response.ok) {
    throw new Error(`Open-Meteo request failed with status ${response.status}`);
  }

  const data = (await response.json()) as OpenMeteoResponse;

  if (!data.current) {
    throw new Error("Weather API returned no current data");
  }

  return createWeatherData(data.current, location, data);
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Cache-Control", "no-store, max-age=0");

  try {
    const location = await getCurrentLocation();
    const cacheKey = `weather:${location.latitude}:${location.longitude}:${location.timezone}`.toLowerCase();
    const staleKey = `weather:stale:${location.latitude}:${location.longitude}:${location.timezone}`.toLowerCase();

    const cached = await kv.get<WeatherData>(cacheKey);
    if (cached) {
      res.setHeader("x-cache", "KV_HIT");
      return res.status(200).json(cached);
    }

    let weather: WeatherData;
    try {
      weather = await fetchWeather(location);
    } catch (upstreamError) {
      console.error("Open-Meteo request failed:", upstreamError);
      try {
        const stale = await kv.get<WeatherData>(staleKey);
        if (stale) {
          try {
            await kv.set(cacheKey, stale, { ex: CACHE_TTL_SECONDS });
          } catch (cacheError) {
            console.warn("Could not cache the stale weather response:", cacheError);
          }
          res.setHeader("x-cache", "STALE");
          return res.status(200).json(stale);
        }
      } catch (cacheError) {
        console.warn("Could not read stale weather cache:", cacheError);
      }
      throw upstreamError;
    }

    try {
      await kv.set(cacheKey, weather, { ex: CACHE_TTL_SECONDS });
      await kv.set(staleKey, weather, { ex: STALE_TTL_SECONDS });
    } catch (err) {
      console.warn("Weather cache write failed:", err);
    }

    res.setHeader("x-cache", "KV_MISS");
    return res.status(200).json(weather);
  } catch (error) {
    console.error("Weather fetch failed:", error);
    return res.status(500).json({ error: "Failed to fetch weather data" });
  }
}
