export interface Activity {
  name: string;
  type?: number;
  details?: string | null;
  detailsUrl?: string | null;
  state?: string | null;
  image?: string | null;
  smallImage?: string | null;
  largeText?: string | null;
  smallText?: string | null;
  timestamps?: { start?: number; end?: number } | null;
}

export interface Presence {
  status: "online" | "idle" | "dnd" | "offline";
  activeDevice?: string | null;
  activities?: Activity[];
  activityDescription?: string | null;
}

export interface Weather {
  time?: string;
  temperature?: number;
  feelsLike?: number;
  weatherCode?: number;
  weatherDescription?: string;
  timezone?: string;
  location?: { city?: string; country?: string };
  sunrise?: string;
  sunset?: string;
  daylightDuration?: number;
  sunshineDuration?: number;
  hourly?: Array<{ hour: number; temperature: number; visibility: number }>;
}

export interface SiteState {
  presence: Presence | null;
  presenceUpdatedAt: number;
  presenceError: boolean;
  weather: Weather | null;
  weatherError: boolean;
}