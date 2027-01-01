export interface LanyardActivity {
  application_id?: string;
  name: string;
  type?: number;
  details?: string | null;
  details_url?: string | null;
  state?: string | null;
  emoji?: {
    id?: string;
    name: string;
    animated?: boolean;
  };
  assets?: {
    large_image?: string;
    large_text?: string;
    small_image?: string;
    small_text?: string;
  };
  timestamps?: {
    start: number;
    end?: number;
  };
}

export interface LanyardPresence {
  active_on_discord_desktop?: boolean;
  active_on_discord_web?: boolean;
  active_on_discord_mobile?: boolean;
  discord_status?: string;
  activities?: LanyardActivity[];
}

export interface StatusData {
  activities?: Array<{
    name: string;
    type?: number;
    details?: string | null;
    detailsUrl?: string | null;
    state?: string | null;
    image?: string | null;
    smallImage?: string | null;
    largeText?: string | null;
    smallText?: string | null;
    timestamps?: {
      start: number;
      end?: number;
    } | null;
  }> | null;
  activity?: {
    name: string;
    type?: number;
    details?: string | null;
    detailsUrl?: string | null;
    state?: string | null;
    image?: string | null;
    smallImage?: string | null;
    largeText?: string | null;
    smallText?: string | null;
    timestamps?: {
      start: number;
      end?: number;
    } | null;
  } | null;
  activeDevice?: string | null;
}
