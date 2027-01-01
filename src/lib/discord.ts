import type {
  LanyardActivity,
  LanyardPresence,
  StatusData,
} from "../@types/discord-status.type";

export const DISCORD_ID = "877018055815868426";

export const statusImages = {
  online: "https://cdn3.emoji.gg/emojis/1514-online-blank.png",
  idle: "https://cdn3.emoji.gg/emojis/5204-idle-blank.png",
  dnd: "https://cdn3.emoji.gg/emojis/4431-dnd-blank.png",
  offline: "https://cdn3.emoji.gg/emojis/6610-invisible-offline-blank.png",
} as const;

export const getStatusImage = (status: string, isActive: boolean) => {
  if (!isActive) return statusImages.offline;
  return statusImages[status as keyof typeof statusImages] || statusImages.offline;
};

export const isPreMiDText = (text?: string | null) =>
  typeof text === "string" && /pre.?mid/i.test(text);

export const sanitizeActivityText = (text?: string | null) => {
  if (!text) return null;
  return isPreMiDText(text) ? null : text;
};

export const getActiveDevice = (presence: {
  active_on_discord_desktop?: boolean;
  active_on_discord_web?: boolean;
  active_on_discord_mobile?: boolean;
}) => {
  if (presence.active_on_discord_desktop) return "Desktop";
  if (presence.active_on_discord_web) return "Web";
  if (presence.active_on_discord_mobile) return "Mobile";
  return null;
};

export const resolveDiscordAsset = (
  applicationId?: string,
  asset?: string
) => {
  if (!asset) {
    return applicationId
      ? `https://dcdn.dstn.to/app-icons/${applicationId}.webp?size=512`
      : null;
  }

  if (asset.startsWith("http://") || asset.startsWith("https://")) {
    return asset;
  }

  const parts = asset.split(":");

  if (parts.length > 1) {
    switch (parts[0]) {
      case "spotify":
        return parts[1] ? `https://i.scdn.co/image/${parts[1]}` : null;
      case "mp":
        return `https://media.discordapp.net/${parts.slice(1).join(":")}`;
      case "twitch":
        return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${parts[1]}.png`;
      case "youtube":
        return `https://i.ytimg.com/vi/${parts[1]}/hqdefault_live.jpg`;
      default:
        return null;
    }
  }

  return applicationId
    ? `https://cdn.discordapp.com/app-assets/${applicationId}/${asset}.webp?size=512`
    : null;
};

export const buildSpotifyTrackUrl = (trackId?: string | null) => {
  if (!trackId) return null;
  return `https://open.spotify.com/track/${trackId}`;
};

export const getPrimaryActivity = (activities: LanyardActivity[] = []): LanyardActivity | null => {
  const candidates = activities.filter(
    (activity) =>
      activity.type !== 4 &&
      typeof activity.name === "string" &&
      activity.name.toLowerCase() !== "spotify" &&
      !isPreMiDText(activity.name)
  );

  return (
    candidates.find(
      (activity) =>
        !isPreMiDText(activity.assets?.large_text) &&
        !isPreMiDText(activity.assets?.small_text)
    ) ||
    candidates[0] ||
    null
  );
};

export const hasActiveDiscordActivity = (
  presence?: Pick<LanyardPresence, "activities" | "spotify"> | null
) =>
  Boolean(
    presence?.spotify ||
      presence?.activities?.some(
        (activity) =>
          activity.type !== 4 &&
          typeof activity.name === "string" &&
          activity.name.trim().length > 0 &&
          !isPreMiDText(activity.name)
      )
  );

export const describeDiscordActivity = (
  presence?: Pick<LanyardPresence, "activities" | "spotify"> | null
): string | null => {
  const descriptions: string[] = [];
  const addDescription = (description: string) => {
    if (
      !descriptions.some(
        (item) => item.toLowerCase() === description.toLowerCase()
      )
    ) {
      descriptions.push(description);
    }
  };
  const spotifyDescription = () => {
    const song =
      typeof presence?.spotify?.song === "string"
        ? presence.spotify.song.trim()
        : "";
    return `listening to ${song || "music"}`;
  };
  let describedSpotify = false;

  for (const activity of presence?.activities ?? []) {
    if (
      activity.type === 4 ||
      typeof activity.name !== "string" ||
      !activity.name.trim() ||
      isPreMiDText(activity.name)
    ) {
      continue;
    }

    const name = activity.name.trim();
    if (name.toLowerCase() === "spotify") {
      addDescription(
        presence?.spotify ? spotifyDescription() : "listening to Spotify"
      );
      describedSpotify = true;
      continue;
    }

    const details =
      typeof activity.details === "string" ? activity.details.trim() : "";
    const reading = /\b(reading|books?|kindle|goodreads)\b/i.test(
      `${name} ${details}`
    );
    const target =
      (activity.type === 2 || activity.type === 3) && details
        ? details
        : name;
    const action = reading
      ? "reading"
      : {
          0: "playing",
          1: "streaming",
          2: "listening to",
          3: "watching",
          5: "competing in",
        }[activity.type ?? -1] || "using";
    const description = reading
      ? details
        ? `reading ${details}`
        : `reading on ${name}`
      : `${action} ${target}`;

    addDescription(description);
  }

  if (presence?.spotify && !describedSpotify) {
    addDescription(spotifyDescription());
  }

  return descriptions.length ? descriptions.join(" and ") : null;
};

export const transformPresence = (presence: LanyardPresence): StatusData => {
  const activityCandidates = (presence.activities ?? []).filter(
    (candidate) =>
      candidate.type !== 4 &&
      typeof candidate.name === "string" &&
      candidate.name.trim().length > 0 &&
      candidate.name.toLowerCase() !== "spotify" &&
      !isPreMiDText(candidate.name)
  );
  const activities = activityCandidates.map((activity) => ({
    name: activity.name,
    type: activity.type,
    details: sanitizeActivityText(activity.details),
    state: sanitizeActivityText(activity.state),
    image: resolveDiscordAsset(
      activity.application_id,
      activity.assets?.large_image
    ),
    smallImage: activity.assets?.small_image
      ? resolveDiscordAsset(activity.application_id, activity.assets.small_image)
      : null,
    largeText: sanitizeActivityText(activity.assets?.large_text),
    smallText: sanitizeActivityText(activity.assets?.small_text),
    timestamps: activity.timestamps || null,
  }));
  const activity = getPrimaryActivity(presence.activities ?? []);

  return {
    activities,
    activeDevice: getActiveDevice(presence),
    activity: activity
      ? {
          name: activity.name,
          type: activity.type,
          details: sanitizeActivityText(activity.details),
          state: sanitizeActivityText(activity.state),
          image: resolveDiscordAsset(
            activity.application_id,
            activity.assets?.large_image
          ),
          smallImage: activity.assets?.small_image
            ? resolveDiscordAsset(
                activity.application_id,
                activity.assets.small_image
              )
            : null,
          largeText: sanitizeActivityText(activity.assets?.large_text),
          smallText: sanitizeActivityText(activity.assets?.small_text),
          timestamps: activity.timestamps || null,
        }
      : null,
    spotify: presence.spotify
      ? {
          album: presence.spotify.album,
          albumArtUrl: presence.spotify.album_art_url,
          artist: presence.spotify.artist,
          song: presence.spotify.song,
          timestamps: presence.spotify.timestamps || null,
          trackId: presence.spotify.track_id || null,
          songUrl: buildSpotifyTrackUrl(presence.spotify.track_id),
        }
      : null,
  };
};

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbed {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  timestamp?: string;
  footer?: {
    text: string;
    icon_url?: string;
  };
}

export async function sendDiscordWebhook(embed: DiscordEmbed): Promise<void> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) {
    return; // Skip silently if no webhook URL is configured
  }

  try {
    const payload = {
      username: "diri.pp.ua",
      avatar_url: "https://diri.pp.ua/favicon.ico",
      embeds: [
        {
          ...embed,
          timestamp: embed.timestamp || new Date().toISOString(),
        },
      ],
    };

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3500),
    });

    if (!res.ok) {
      console.error(`Discord webhook status error: ${res.status} ${res.statusText}`);
    }
  } catch (error) {
    console.error("Failed to send Discord webhook:", error);
  }
}
