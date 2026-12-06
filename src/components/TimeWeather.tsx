import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import {
  Clock,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudMoonRain,
  CloudRain,
  CloudSnow,
  CloudSun,
  CloudSunRain,
  Moon,
  Sun,
} from "lucide-react";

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
};

const DEFAULT_TIMEZONE = "Asia/Jakarta";
const WEATHER_REFRESH_MS = 10 * 60 * 1000;

const getWeatherIcon = (code: number, isNight: boolean): LucideIcon => {
  if (code === 0) return isNight ? Moon : Sun;

  if (code >= 1 && code <= 3) return isNight ? CloudMoon : CloudSun;
  if (code >= 45 && code <= 48) return CloudFog;
  if (code >= 51 && code <= 67) return isNight ? CloudMoonRain : CloudSunRain;
  if (code >= 71 && code <= 77) return CloudSnow;
  if (code >= 80 && code <= 82) return isNight ? CloudMoonRain : CloudSunRain;
  if (code >= 95 && code <= 99) return CloudLightning;

  return Cloud;
};

const getIconStyle = (code: number, isNight: boolean) => {
  if (code === 0) {
    return {
      className: isNight ? "text-indigo-300" : "text-amber-400",
      animate: { rotate: [0, 4, 0, -4, 0] },
      transition: { duration: 4, repeat: Infinity, ease: "easeInOut" as const },
    };
  }

  if (code >= 51 && code <= 67) {
    return {
      className: "text-[var(--accent)]",
      animate: { y: [0, -1.5, 0, 1.5, 0] },
      transition: { duration: 2.2, repeat: Infinity, ease: "easeInOut" as const },
    };
  }

  if (code >= 80 && code <= 82) {
    return {
      className: "text-[var(--accent)]",
      animate: { y: [0, -2, 0, 2, 0] },
      transition: { duration: 2, repeat: Infinity, ease: "easeInOut" as const },
    };
  }

  if (code >= 71 && code <= 77) {
    return {
      className: "text-slate-300",
      animate: { y: [0, -1, 0, 1, 0] },
      transition: { duration: 3, repeat: Infinity, ease: "easeInOut" as const },
    };
  }

  if (code >= 95 && code <= 99) {
    return {
      className: "text-violet-400",
      animate: { x: [0, -1, 1, -1, 1, 0], rotate: [0, -2, 2, -2, 2, 0] },
      transition: { duration: 0.9, repeat: Infinity, ease: "easeInOut" as const },
    };
  }

  if (code >= 45 && code <= 48) {
    return {
      className: "text-slate-300",
      animate: { y: [0, -1, 0, 1, 0] },
      transition: { duration: 3, repeat: Infinity, ease: "easeInOut" as const },
    };
  }

  return {
    className: isNight ? "text-indigo-300" : "text-amber-400",
    animate: { y: [0, -1, 0, 1, 0] },
    transition: { duration: 2.8, repeat: Infinity, ease: "easeInOut" as const },
  };
};

const getShortOffset = (timeZone: string) => {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    }).formatToParts(new Date());

    return parts.find((part) => part.type === "timeZoneName")?.value || "";
  } catch {
    return "";
  }
};

const formatLocationUpdatedAt = (timestamp?: string) => {
  if (!timestamp) return "Location update time unavailable";

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Location update time unavailable";

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
};

const isNormallyAwake = (hourDecimal: number) =>
  hourDecimal >= 6 && hourDecimal < 22.5;

export const shouldShowAwakeStatus = (
  hourDecimal: number,
  isDiscordActive: boolean
) => isDiscordActive || isNormallyAwake(hourDecimal);

export const getAwakeStatusText = (
  hourDecimal: number,
  isDiscordActive: boolean,
  discordActivityDescription?: string | null
) => {
  if (isDiscordActive && !isNormallyAwake(hourDecimal)) {
    return discordActivityDescription
      ? `I'm ${discordActivityDescription}, so I should be awake.`
      : "I'm doing something on Discord, so I should be awake.";
  }
  return shouldShowAwakeStatus(hourDecimal, isDiscordActive)
    ? "I'm probably awake right now."
    : "I'm probably asleep right now.";
};

const getTimePartsInZone = (timeZone: string) => {
  const now = new Date();

  try {
    const date = new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(now);

    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(now);

    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");

    const time = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(now);

    const offset = getShortOffset(timeZone);

    return {
      text: `${date} · ${time}${offset ? ` ${offset}` : ""}`,
      hour,
      minute,
    };
  } catch {
    return {
      text: now.toLocaleString("en-US"),
      hour: now.getHours(),
      minute: now.getMinutes(),
    };
  }
};

const TimeWeather = ({
  isDiscordActive = false,
  discordActivityDescription,
}: {
  isDiscordActive?: boolean;
  discordActivityDescription?: string | null;
}) => {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [timeText, setTimeText] = useState("");
  const [timeIsNight, setTimeIsNight] = useState(false);
  const [awakeStatusText, setAwakeStatusText] = useState(
    "I'm probably awake right now."
  );

  const timeZone = weather?.timezone || DEFAULT_TIMEZONE;
  const isNight = weather ? !weather.isDay : timeIsNight;

  const iconCode = weather?.weatherCode ?? (isNight ? 1 : 0);
  const WeatherIcon = getWeatherIcon(iconCode, isNight);
  const iconStyle = getIconStyle(iconCode, isNight);

  useEffect(() => {
    const updateTime = () => {
      const { text, hour, minute } = getTimePartsInZone(timeZone);

      setTimeText(text);

      const hourDecimal = hour + minute / 60;
      setTimeIsNight(hourDecimal >= 18 || hourDecimal < 6);
      setAwakeStatusText(
        getAwakeStatusText(
          hourDecimal,
          isDiscordActive,
          discordActivityDescription
        )
      );
    };

    updateTime();
    const interval = window.setInterval(updateTime, 1000);

    return () => window.clearInterval(interval);
  }, [timeZone, isDiscordActive, discordActivityDescription]);

  useEffect(() => {
    let cancelled = false;

    const fetchWeather = async () => {
      try {
        const response = await fetch("/api/weather", {
          cache: "no-store",
        });

        if (!response.ok) return;

        const data: WeatherData = await response.json();

        if (!cancelled && data && typeof data.temperature === "number") {
          setWeather(data);
        }
      } catch (error) {
        console.error("Failed to fetch weather:", error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchWeather();
    const interval = window.setInterval(fetchWeather, WEATHER_REFRESH_MS);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  const locationTooltip = weather
    ? `${weather.city}, ${weather.country} · updated ${formatLocationUpdatedAt(
        weather.locationUpdatedAt
      )}`
    : "";

  return (
    <div className="space-y-1 text-sm text-[var(--text-secondary)]">
      <button
        type="button"
        aria-describedby="awake-tooltip"
        className="group relative flex cursor-help items-center gap-1.5 bg-transparent p-0 text-left font-medium text-[var(--text-primary)]"
      >
        <motion.div
          className="inline-flex"
          animate={iconStyle.animate}
          transition={iconStyle.transition}
        >
          {loading ? (
            <Clock
              data-testid="time-icon"
              className="h-3.5 w-3.5 text-[var(--text-secondary)]"
            />
          ) : (
            <WeatherIcon
              data-testid="time-icon"
              className={`h-3.5 w-3.5 ${iconStyle.className}`}
            />
          )}
        </motion.div>

        <span>{timeText}</span>

        <span
          id="awake-tooltip"
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-0 z-50 mb-2 w-max max-w-[calc(100vw-2rem)] origin-bottom-left scale-95 whitespace-normal rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] px-4 py-2.5 text-xs text-[var(--text-primary)] opacity-0 shadow-lg backdrop-blur-xl transition-all duration-200 group-hover:scale-100 group-hover:opacity-100 group-focus:scale-100 group-focus:opacity-100"
        >
          {awakeStatusText}
        </span>
      </button>

      {!loading && weather && (
        <p>
          It&apos;s{" "}
          <span className="relative inline-flex items-center">
            <button
              type="button"
              aria-describedby="feels-like-tooltip"
              className="peer/temp font-semibold text-[var(--text-primary)]"
            >
              {weather.temperature}°C
            </button>

            <span
              id="feels-like-tooltip"
              role="tooltip"
              className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 whitespace-normal rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] px-4 py-2.5 text-center text-xs text-[var(--text-secondary)] shadow-lg backdrop-blur-xl peer-hover/temp:block peer-focus/temp:block"
            >
              Feels like {weather.feelsLike}°C
            </span>
          </span>{" "}
          with{" "}
          <span className="text-[var(--text-secondary)]">
            {weather.weatherDescription.toLowerCase()}
          </span>{" "}
          in{" "}
          <span className="relative inline-flex">
            <button
              type="button"
              aria-describedby="location-tooltip"
              className="peer/location inline-flex items-center font-semibold text-[var(--text-primary)]"
            >
              {weather.city}
            </button>
            <span
              id="location-tooltip"
              role="tooltip"
              className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 whitespace-normal rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] px-4 py-2.5 text-center text-xs font-normal text-[var(--text-secondary)] shadow-lg backdrop-blur-xl peer-hover/location:block peer-focus/location:block"
            >
              {locationTooltip}
            </span>
          </span>
          .
        </p>
      )}
    </div>
  );
};

export default TimeWeather;
