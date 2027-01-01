export interface Activity {
  name: string;
  type?: number;
  details?: string | null;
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
  spotify?: {
    song?: string;
    artist?: string;
    album?: string;
    albumArtUrl?: string;
    trackId?: string;
    timestamps?: { start?: number; end?: number } | null;
  } | null;
}

export interface Weather {
  temperature?: number;
  weatherCode?: number;
  weatherDescription?: string;
  timezone?: string;
  location?: { city?: string; country?: string };
}

export interface SiteState {
  presence: Presence | null;
  presenceUpdatedAt: number;
  presenceError: boolean;
  weather: Weather | null;
  weatherError: boolean;
}
