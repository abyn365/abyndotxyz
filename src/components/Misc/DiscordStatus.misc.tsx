import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Activity, Disc3, ExternalLink, Music } from "lucide-react";
import { useTheme } from "../ThemeProvider";

import { DISCORD_ID } from "../../lib/discord";
import { getTimestampProgress } from "../../lib/discord-progress";
const LANYARD_SOCKET = "wss://api.lanyard.rest/socket";

import { LanyardActivity, LanyardPresence, StatusData } from "../../@types/discord-status.type";

const formatTime = (ms: number): string => {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
};

const buildSpotifyTrackUrl = (trackId?: string | null) => {
  if (!trackId) return null;
  return `https://open.spotify.com/track/${trackId}`;
};

const isPreMiDText = (text?: string) =>
  typeof text === "string" && /pre.?mid/i.test(text);

const sanitizeActivityText = (text?: string) => {
  if (!text) return null;
  return isPreMiDText(text) ? null : text;
};

const getActiveDevice = (presence: LanyardPresence) => {
  if (presence.active_on_discord_desktop) return "Desktop";
  if (presence.active_on_discord_web) return "Web";
  if (presence.active_on_discord_mobile) return "Mobile";
  return null;
};

const resolveDiscordAsset = (applicationId?: string, asset?: string) => {
  if (!asset) {
    return applicationId
      ? `https://dcdn.dstn.to/app-icons/${applicationId}.webp?size=512`
      : null;
  }

  if (asset.startsWith("http://") || asset.startsWith("https://")) return asset;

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

const toStatusData = (presence: LanyardPresence): StatusData => {
  const activities = Array.isArray(presence.activities)
    ? presence.activities
    : [];
  const activityCandidates = activities.filter(
    (activity) =>
      [0, 2, 3].includes(activity.type ?? -1) &&
      activity.name !== "Spotify" &&
      !isPreMiDText(activity.name)
  );
  const activity =
    activityCandidates.find(
      (candidate) =>
        !isPreMiDText(candidate.assets?.large_text) &&
        !isPreMiDText(candidate.assets?.small_text)
    ) ||
    activityCandidates[0] ||
    null;

  return {
    activities: activities
      .filter(
        (candidate) =>
          candidate.type !== 4 &&
          typeof candidate.name === "string" &&
          candidate.name.trim().length > 0 &&
          candidate.name !== "Spotify" &&
          !isPreMiDText(candidate.name)
      )
      .map((candidate) => ({
        name: candidate.name,
        type: candidate.type,
        details: sanitizeActivityText(candidate.details),
        state: sanitizeActivityText(candidate.state),
        image: resolveDiscordAsset(
          candidate.application_id,
          candidate.assets?.large_image
        ),
        smallImage: candidate.assets?.small_image
          ? resolveDiscordAsset(
              candidate.application_id,
              candidate.assets.small_image
            )
          : null,
        largeText: sanitizeActivityText(candidate.assets?.large_text),
        smallText: sanitizeActivityText(candidate.assets?.small_text),
        timestamps: candidate.timestamps || null,
      })),
    activeDevice: getActiveDevice(presence),
    activity: activity
      ? {
          name: activity.name,
          type: activity.type,
          details: sanitizeActivityText(activity.details) || undefined,
          state: sanitizeActivityText(activity.state) || undefined,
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
          largeText:
            sanitizeActivityText(activity.assets?.large_text) || undefined,
          smallText:
            sanitizeActivityText(activity.assets?.small_text) || undefined,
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

const Visualizer = ({ isPlaying }: { isPlaying: boolean }) => {
  const [barHeights, setBarHeights] = useState<number[]>([38, 64, 48]);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isPlaying) {
      intervalRef.current = setInterval(() => {
        setBarHeights([0, 0, 0].map(() => Math.random() * 68 + 24));
      }, 160);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setBarHeights([38, 64, 48]);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isPlaying]);

  return (
    <div className="flex h-3 items-end gap-[2px]" aria-hidden="true">
      {barHeights.map((height, index) => (
        <motion.span
          key={index}
          className={`w-[2px] rounded-full ${
            isPlaying ? "bg-[var(--accent)]" : "bg-[var(--card-border)]"
          }`}
          animate={{ height: `${height}%` }}
          transition={{ duration: 0.15, ease: "easeOut" }}
        />
      ))}
    </div>
  );
};

const ProgressBar = ({
  current,
  total,
  label,
}: {
  current: number;
  total: number;
  label: string;
}) => {
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 1;
  const safeCurrent = Number.isFinite(current)
    ? Math.min(Math.max(current, 0), safeTotal)
    : 0;
  const percent = (safeCurrent / safeTotal) * 100;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeTotal}
      aria-valuenow={safeCurrent}
      aria-valuetext={`${formatTime(safeCurrent)} of ${formatTime(safeTotal)}`}
      className="h-1 w-full overflow-hidden rounded-full bg-[var(--accent-bar)]"
    >
      <div
        aria-hidden="true"
        className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
};

const stringFromType = (type?: number) => {
  switch (type) {
    case 0:
      return "Playing";
    case 1:
      return "Streaming";
    case 2:
      return "Listening to";
    case 3:
      return "Watching";
    case 4:
      return "Custom status";
    default:
      return "Activity";
  }
};

const ActionChip = ({
  icon,
  children,
  href,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  href?: string | null;
}) => {
  const classes =
    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--hover-bg)]";

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={classes}
        style={{ borderColor: "var(--card-border)" }}
      >
        {icon}
        {children}
      </a>
    );
  }

  return (
    <span className={classes} style={{ borderColor: "var(--card-border)" }}>
      {icon}
      {children}
    </span>
  );
};

const ActivityPanel = ({
  activity,
  activeDevice,
  theme,
  now,
}: {
  activity: NonNullable<StatusData["activity"]>;
  activeDevice: string | null | undefined;
  theme: "light" | "dark";
  now: number;
}) => {
  const rawTextParts = [activity.details, activity.state, activity.smallText]
    .flatMap((part) => part?.split(/\n+/) ?? [])
    .map((part) => part.trim())
    .filter(Boolean);
  const readableDetails = rawTextParts
    .map((part) => {
      const viewingMatch = part.match(/^Viewing\s+"(.+?)"(?:\s+mainpage)?$/i);
      return viewingMatch?.[1] || part;
    })
    .filter(
      (part, index, parts) =>
        parts.findIndex(
          (candidate) => candidate.toLowerCase() === part.toLowerCase()
        ) === index
    );
  const title =
    readableDetails.find((part) => !/^chapter\s*:/i.test(part)) ||
    activity.largeText?.trim() ||
    activity.name ||
    "Not Active";
  const activityLabel = activity.name
    ? `${stringFromType(activity.type)} ${activity.name}`
    : stringFromType(activity.type);
  const elapsedTime =
    typeof activity.timestamps?.start === "number" &&
    Number.isFinite(activity.timestamps.start) &&
    activity.timestamps.start >= 0 &&
    Number.isFinite(now)
      ? Math.max(Math.floor((now - activity.timestamps.start) / 1000), 0)
      : 0;
  const elapsedText =
    elapsedTime > 0
      ? `${Math.floor(elapsedTime / 60)}:${(elapsedTime % 60)
          .toString()
          .padStart(2, "0")} elapsed`
      : null;
  const activityProgress = getTimestampProgress(
    activity.timestamps?.start,
    activity.timestamps?.end,
    now
  );
  const activityProgressText = activityProgress
    ? `${formatTime(activityProgress.current)} / ${formatTime(
        activityProgress.duration
      )}`
    : "";
  const subtitle =
    activity.type === 2 || activity.type === 3 ? undefined : activity.state;
  const details: string[] = [];
  readableDetails.forEach((part) => {
    if (part.toLowerCase() !== title.toLowerCase()) details.push(part);
  });
  if (activity.type === 2 && activity.largeText)
    details.push(activity.largeText);
  const descriptionParts = details.filter(
    (part, index, parts) =>
      part &&
      parts.findIndex(
        (candidate) => candidate.toLowerCase() === part.toLowerCase()
      ) === index
  );
  const description = descriptionParts.length
    ? descriptionParts.join(" · ")
    : "Available Discord activity";

  const overlayClass =
    theme === "dark"
      ? "pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.015),transparent_40%)]"
      : "pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(0,0,0,0.015),transparent_40%)]";

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden px-1 py-1 sm:px-2 sm:py-2">
      <div className={overlayClass} />
      <div className="relative grid h-full items-center gap-3 [grid-template-columns:auto_minmax(0,1fr)]">
        <div className="relative shrink-0">
          {activity.image ? (
            <div className="relative h-14 w-14 overflow-hidden rounded-xl border border-[var(--card-border)] shadow-md sm:h-16 sm:w-16">
              <Image
                src={activity.image}
                fill
                sizes="64px"
                alt={title}
                className="object-cover"
                unoptimized
                draggable={false}
              />
              {activity.smallImage && (
                <div className="absolute bottom-0 right-0 h-5 w-5 overflow-hidden rounded-full border-2 border-[var(--card-bg)] bg-[var(--card-bg)] shadow-md sm:h-6 sm:w-6">
                  <div className="absolute inset-0 rounded-full bg-[rgba(0,0,0,0.18)]" />
                  <Image
                    src={activity.smallImage}
                    fill
                    sizes="24px"
                    alt={activity.smallText || title}
                    className="object-cover"
                    unoptimized
                    draggable={false}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-[var(--card-border)] bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)] shadow-md sm:h-16 sm:w-16">
              <Disc3 className="h-6 w-6 text-[var(--text-secondary)]" />
            </div>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <ActionChip icon={<Activity className="h-3 w-3 text-[var(--text-secondary)]" />}>
              Discord activity
            </ActionChip>
            {activeDevice ? (
              <ActionChip icon={null}>{activeDevice}</ActionChip>
            ) : null}
          </div>

          <div className="mt-2 min-w-0 space-y-0.5">
            <p className="truncate text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-secondary)] sm:text-[12px]">
              {activityLabel}
            </p>
            <h3 className="truncate text-[15px] font-semibold leading-5 tracking-tight text-[var(--text-primary)] sm:text-base">
              {title}
            </h3>
            <p className="truncate text-[12px] leading-5 text-[var(--text-secondary)] sm:text-[13px]">
              {description}
            </p>
            {(subtitle || elapsedText) && !details.length && (
              <p className="truncate text-[12px] leading-5 text-[var(--text-secondary)] sm:text-[13px]">
                {subtitle && elapsedText
                  ? `${subtitle} · ${elapsedText}`
                  : subtitle || elapsedText}
              </p>
            )}
            {activityProgress ? (
              <div className="mt-2 space-y-1.5">
                <ProgressBar
                  current={activityProgress.current}
                  total={activityProgress.duration}
                  label="Activity progress"
                />
                <div className="flex items-center justify-between gap-3 text-[10px] text-[var(--text-secondary)]">
                  <span className="shrink-0 tabular-nums">
                    {activityProgressText}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

const SpotifyPanel = ({
  spotify,
  now,
  theme,
}: {
  spotify: NonNullable<StatusData["spotify"]>;
  now: number;
  theme: "light" | "dark";
}) => {
  const spotifyUrl =
    spotify.spotifyUrl ||
    spotify.songUrl ||
    buildSpotifyTrackUrl(spotify.trackId);
  const progress = getTimestampProgress(
    spotify.timestamps?.start,
    spotify.timestamps?.end,
    now
  );
  const overlayClass =
    theme === "dark"
      ? "pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.015),transparent_40%)]"
      : "pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(0,0,0,0.015),transparent_40%)]";

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden px-1 py-1 sm:px-2 sm:py-2">
      <div className={overlayClass} />
      <div className="relative grid h-full items-center gap-3 [grid-template-columns:auto_minmax(0,1fr)]">
        <div className="relative shrink-0">
          <div className="relative h-14 w-14 overflow-hidden rounded-xl border border-[var(--card-border)] shadow-md sm:h-16 sm:w-16">
            {spotify.albumArtUrl ? (
              <Image
                src={spotify.albumArtUrl}
                fill
                sizes="64px"
                alt={spotify.song}
                className="object-cover"
                unoptimized
                draggable={false}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[color-mix(in_srgb,var(--text-primary)_5%,transparent)]">
                <Music className="h-6 w-6 text-[var(--text-secondary)]" />
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <ActionChip icon={<Music className="h-3 w-3 text-[var(--text-secondary)]" />}>
              Spotify
            </ActionChip>
            {spotifyUrl ? (
              <ActionChip
                icon={<ExternalLink className="h-3 w-3" />}
                href={spotifyUrl}
              >
                Open track
              </ActionChip>
            ) : null}
          </div>

          <div className="mt-2 min-w-0">
            <h3 className="truncate text-[15px] font-semibold leading-5 tracking-tight text-[var(--text-primary)] sm:text-base">
              {spotify.song || "Unknown track"}
            </h3>
            <p className="mt-0.5 truncate text-[12px] leading-5 text-[var(--text-secondary)] sm:text-[13px]">
              {spotify.artist || "Unknown artist"} ·{" "}
              {spotify.album || "Listening now"}
            </p>
          </div>

          <div className="mt-2 space-y-1.5">
            {progress ? (
              <ProgressBar
                current={progress.current}
                total={progress.duration}
                label="Track progress"
              />
            ) : null}
            <div className="flex items-center justify-between gap-3 text-[10px] text-[var(--text-secondary)]">
              <Visualizer isPlaying={true} />
              <span className="shrink-0 tabular-nums">
                {progress
                  ? `${formatTime(progress.current)} / ${formatTime(
                      progress.duration
                    )}`
                  : "Playing now"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const DiscordStatus = ({
  status: providedStatus,
  discordStatus,
  presenceState,
  presenceUpdatedAt,
}: {
  status?: StatusData | null;
  discordStatus?: LanyardPresence["discord_status"];
  presenceState?: "connecting" | "live" | "stale" | "unavailable";
  presenceUpdatedAt?: number | null;
}) => {
  const { theme } = useTheme();
  const [fetchedStatus, setFetchedStatus] = useState<StatusData | null>(null);
  const [fetchedLoading, setFetchedLoading] = useState(true);
  const [now, setNow] = useState(0);
  const status =
    providedStatus === undefined ? fetchedStatus : providedStatus;
  const loading =
    providedStatus === undefined ? fetchedLoading : false;
  const shouldFetchStatus = providedStatus === undefined;

  const applyStatus = (statusData: StatusData) => {
    setFetchedStatus(statusData);
    setFetchedLoading(false);
  };

  useEffect(() => {
    if (!shouldFetchStatus) return;

    let socket: WebSocket | null = null;
    let heartbeat: NodeJS.Timeout | null = null;
    let fallbackPoll: NodeJS.Timeout | null = null;

    const fetchStatus = async () => {
      try {
        const statusRes = await fetch("/api/discord-status");
        applyStatus(await statusRes.json());
      } catch (error) {
        console.error("Failed to fetch activity data:", error);
        setFetchedLoading(false);
      }
    };

    try {
      socket = new WebSocket(LANYARD_SOCKET);
      socket.addEventListener("message", (event) => {
        const payload = JSON.parse(event.data);

        if (payload.op === 1) {
          const heartbeatInterval = payload.d?.heartbeat_interval ?? 30000;
          heartbeat = setInterval(() => {
            socket?.send(JSON.stringify({ op: 3 }));
          }, heartbeatInterval);
          socket?.send(
            JSON.stringify({ op: 2, d: { subscribe_to_id: DISCORD_ID } })
          );
          return;
        }

        if (
          payload.op === 0 &&
          ["INIT_STATE", "PRESENCE_UPDATE"].includes(payload.t)
        ) {
          applyStatus(toStatusData(payload.d));
        }
      });
      socket.addEventListener("error", fetchStatus);
      socket.addEventListener("close", () => {
        if (heartbeat) clearInterval(heartbeat);
        fallbackPoll = setInterval(fetchStatus, 10000);
      });
    } catch (error) {
      console.error("Failed to connect to Lanyard websocket:", error);
      fetchStatus();
      fallbackPoll = setInterval(fetchStatus, 10000);
    }

    return () => {
      if (heartbeat) clearInterval(heartbeat);
      if (fallbackPoll) clearInterval(fallbackPoll);
      socket?.close();
    };
  }, [shouldFetchStatus]);

  useEffect(() => {
    const activityStart = status?.activity?.timestamps?.start;
    const hasActivityStart =
      typeof activityStart === "number" &&
      Number.isFinite(activityStart) &&
      activityStart >= 0;
    const hasSpotifyProgress = Boolean(
      getTimestampProgress(
        status?.spotify?.timestamps?.start,
        status?.spotify?.timestamps?.end
      )
    );
    if (!hasActivityStart && !hasSpotifyProgress) return;

    const updateNow = () => setNow(Date.now());
    updateNow();
    const interval = setInterval(updateNow, 1000);
    return () => {
      clearInterval(interval);
    };
  }, [
    status?.activity?.timestamps?.start,
    status?.activity?.timestamps?.end,
    status?.spotify?.timestamps?.start,
    status?.spotify?.timestamps?.end,
  ]);

  if (loading) return null;

  const multipleActivities =
    status?.activities && status.activities.length > 0
      ? status.activities
      : status?.activity
        ? [status.activity]
        : [];
  const hasActivity = multipleActivities.length > 0;
  const hasSpotify = Boolean(status?.spotify);
  const freshnessLabel = presenceState
    ? {
        connecting: "Checking Discord",
        live: "Live",
        stale: "Presence stale",
        unavailable: "Presence unavailable",
      }[presenceState]
    : null;
  const hasPresenceUpdate =
    typeof presenceUpdatedAt === "number" &&
    Number.isFinite(presenceUpdatedAt);
  const formattedPresenceUpdate = hasPresenceUpdate
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(presenceUpdatedAt)
    : null;

  return (
    <div className="w-full" style={{ perspective: "1000px" }}>
      <motion.div
        className={
          hasActivity && hasSpotify
            ? "grid gap-2 md:grid-cols-2 md:items-stretch"
            : "grid gap-2"
        }
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
      >
        {multipleActivities.map((activity, index) => (
          <ActivityPanel
            key={`${activity.type ?? "activity"}:${activity.name}:${index}`}
            activity={activity}
            activeDevice={status?.activeDevice}
            theme={theme}
            now={now}
          />
        ))}

        {hasSpotify ? (
          <SpotifyPanel
            spotify={status!.spotify!}
            now={now}
            theme={theme}
          />
        ) : null}

        {!hasActivity && !hasSpotify ? (
          <div className="px-1 py-2">
            <div className="flex items-center gap-2 text-[var(--text-secondary)]">
              <Activity className="h-4 w-4 text-[var(--text-secondary)]" />
              <span className="text-sm font-medium">Discord activity</span>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {presenceState === "unavailable"
                ? "Could not verify Discord status."
                : discordStatus === "offline"
                  ? presenceState === "stale"
                    ? "Last reported offline on Discord."
                    : "Offline on Discord."
                  : "Not doing anything right now."}
            </p>
          </div>
        ) : null}
        {freshnessLabel ? (
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 pt-1 text-xs text-[var(--text-secondary)]"
            role="status"
          >
            <span>{freshnessLabel}</span>
            {hasPresenceUpdate ? (
              <span>
                Last updated{" "}
                <time dateTime={new Date(presenceUpdatedAt!).toISOString()}>
                  {formattedPresenceUpdate}
                </time>
              </span>
            ) : null}
          </div>
        ) : null}
      </motion.div>
    </div>
  );
};

export default DiscordStatus;
