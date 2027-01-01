<script lang="ts">
  import { getContext, onDestroy, onMount } from "svelte";
  import PanelControls from "./PanelControls.svelte";
  import { normalizeAmllLyrics } from "./ttml-lyrics";
  import type { SiteState } from "#lib/site-state";
  import { matchYouTubeMusicTrack } from "./music-matching";
  import { getDiscordPlaybackPosition } from "./music-sync";

  interface Track {
    videoId: string;
    title: string;
    artist: string;
    thumbnail: string;
    duration: string;
    isExplicit?: boolean;
  }
  interface LyricLine {
    id: string;
    startMs: number;
    endMs: number;
    text: string;
    words?: Array<{ startMs: number; endMs: number; text: string }>;
    translation?: string;
    romanization?: string;
    isBackground?: boolean;
  }
  interface PhotoTrackRequest {
    photoId: string;
    active: boolean;
    userGesture?: boolean;
    music?: {
      videoId?: string;
      title: string;
      artist: string;
      artworkUrl?: string;
      sourceUrl?: string;
      startMs?: number;
    } | null;
  }
  interface RestorableTrack {
    track: Track | null;
    source: "manual" | "Discord" | "Photo";
    timeMs: number;
    wasPlaying: boolean;
  }
  type PanelSize = "normal" | "minimized" | "maximized";

  const live = getContext<SiteState>("site-live");
  let query = $state("");
  let results = $state<Track[]>([]);
  let queue = $state<Track[]>([]);
  let current = $state<Track | null>(null);
  let expanded = $state(false);
  let minimized = $state(false);
  let maximized = $state(false);
  let searching = $state(false);
  let playing = $state(false);
  let statusMessage = $state("");
  let lyrics = $state<LyricLine[]>([]);
  let lyricsSource = $state("");
  let lyricsOpen = $state(false);
  let autoPhotoMusic = $state(true);
  let playbackSource = $state<"manual" | "Discord" | "Photo">("manual");
  let manualOverride = false;
  let autoplayBlocked = $state(false);
  let currentMs = $state(0);
  let durationMs = $state(0);
  let volume = $state("70");
  let timeValue = $state("0");
  let scrubbing = $state(false);
  let playerHost: HTMLDivElement;
  let player: InstanceType<NonNullable<Window["YT"]>["Player"]> | undefined;
  let playerReady = $state(false);
  let progressTimer = 0;
  let lyricsController: AbortController | undefined;
  let automaticSearchController: AbortController | undefined;
  let activeVideoId = "";
  let pendingAutoplay = false;
  let pendingStartSeconds = 0;
  let audioEnabled = false;
  let explicitlyPaused = false;
  let lastDiscordTrackKey = "";
  let activePhotoId = "";
  let photoRestore: RestorableTrack | null = null;
  let panelSize: PanelSize = $derived(maximized ? "maximized" : minimized ? "minimized" : "normal");

  $effect(() => {
    const track = current;
    if (!track) return;
    if (playerReady && player && (activeVideoId !== track.videoId || pendingAutoplay)) {
      if (pendingAutoplay) {
        player.loadVideoById({ videoId: track.videoId, startSeconds: pendingStartSeconds });
      } else {
        player.cueVideoById(track.videoId);
      }
      activeVideoId = track.videoId;
      currentMs = pendingStartSeconds * 1000;
      pendingAutoplay = false;
    } else if (!player) {
      initializePlayer(track.videoId);
    }
    void loadLyrics(track);
  });

  $effect(() => {
    live.presenceUpdatedAt;
    const spotify = live.presence?.spotify;
    if (
      playbackSource !== "Discord" ||
      !playing ||
      !playerReady ||
      !player ||
      !spotify?.timestamps?.start ||
      spotify.timestamps.start > Date.now()
    ) return;

    const expected = getDiscordPlaybackPosition(
      spotify.timestamps.start,
      Date.now(),
      durationMs / 1000
    );
    if (expected !== null && Math.abs(player.getCurrentTime() - expected) > 4) {
      player.seekTo(expected, true);
    }
  });

  $effect(() => {
    const spotify = live.presence?.spotify;
    const key = spotify
      ? `${spotify.trackId || ""}:${spotify.song || ""}:${spotify.artist || ""}`
      : "";
    if (!key) {
      automaticSearchController?.abort();
      lastDiscordTrackKey = "";
      if (playbackSource === "Discord") {
        player?.pauseVideo();
        playing = false;
        current = null;
        playbackSource = "manual";
      }
      return;
    }
    if (key === lastDiscordTrackKey || playbackSource === "Photo" || manualOverride) return;
    if (!spotify) return;
    lastDiscordTrackKey = key;
    void resolveDiscordTrack(spotify, key);
  });

  onMount(() => {
    autoPhotoMusic = localStorage.getItem("auto-photo-music") !== "false";
    audioEnabled = sessionStorage.getItem("audio-enabled") === "true";
    volume = localStorage.getItem("music-volume") || "70";
    const savedSize = sessionStorage.getItem("music-panel-size");
    if (savedSize === "normal" || savedSize === "minimized" || savedSize === "maximized") {
      setPanelSize(savedSize);
    }
    const onPhotoTrack = (event: Event) => {
      handlePhotoTrack((event as CustomEvent<PhotoTrackRequest>).detail);
    };
    const onPreviewTrack = (event: Event) => {
      const detail = (event as CustomEvent<{ track: Track; startMs: number }>).detail;
      if (!detail?.track) return;
      photoRestore = null;
      activePhotoId = "";
      playbackSource = "manual";
      manualOverride = true;
      explicitlyPaused = false;
      expanded = true;
      setTrack(detail.track, true, Math.max(0, detail.startMs) / 1000);
    };
    const onOpenPhotoLyrics = () => {
      playbackSource = "manual";
      photoRestore = null;
      activePhotoId = "";
      minimized = false;
      expanded = true;
      lyricsOpen = true;
    };
    window.addEventListener("site:photo-track", onPhotoTrack);
    window.addEventListener("site:admin-preview-track", onPreviewTrack);
    window.addEventListener("site:open-photo-lyrics", onOpenPhotoLyrics);
    return () => {
      window.removeEventListener("site:photo-track", onPhotoTrack);
      window.removeEventListener("site:admin-preview-track", onPreviewTrack);
      window.removeEventListener("site:open-photo-lyrics", onOpenPhotoLyrics);
    };
  });

  onDestroy(() => {
    if (typeof window !== "undefined") window.clearInterval(progressTimer);
    lyricsController?.abort();
    automaticSearchController?.abort();
    player?.destroy();
  });

  async function search(event: SubmitEvent) {
    event.preventDefault();
    const cleanQuery = query.trim();
    if (!cleanQuery || cleanQuery.length > 120 || searching) return;
    searching = true;
    statusMessage = "";
    try {
      const response = await fetch(`/api/music-search?q=${encodeURIComponent(cleanQuery)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Search returned ${response.status}`);
      results = data.tracks || [];
      if (!results.length) statusMessage = "No matching tracks.";
    } catch (error) {
      statusMessage = error instanceof Error ? error.message : "Music search failed.";
    } finally {
      searching = false;
    }
  }

  function setTrack(track: Track, autoplay = false, startSeconds = 0) {
    pendingAutoplay = autoplay;
    pendingStartSeconds = Math.max(0, startSeconds);
    currentMs = pendingStartSeconds * 1000;
    durationMs = 0;
    timeValue = String(pendingStartSeconds);
    current = track;
    autoplayBlocked = false;
    if (playerReady && player && (activeVideoId !== track.videoId || autoplay)) {
      if (autoplay) {
        player.loadVideoById({ videoId: track.videoId, startSeconds: pendingStartSeconds });
      } else {
        player.cueVideoById(track.videoId);
      }
      activeVideoId = track.videoId;
      pendingAutoplay = false;
    }
  }

  function parseYouTubeVideoId(sourceUrl?: string): string | null {
    if (!sourceUrl) return null;
    try {
      const url = new URL(sourceUrl);
      if (url.protocol !== "https:") return null;
      const host = url.hostname.toLowerCase();
      const id = host === "youtu.be"
        ? url.pathname.slice(1)
        : ["youtube.com", "www.youtube.com", "music.youtube.com", "youtube-nocookie.com"].includes(host)
          ? url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1]
          : null;
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  function handlePhotoTrack(detail?: PhotoTrackRequest) {
    if (!detail) return;
    if (!detail.active) {
      if (detail.photoId === activePhotoId) restorePhotoTrack();
      return;
    }

    activePhotoId = detail.photoId;
    const music = detail.music;
    const videoId = music?.videoId && /^[\w-]{11}$/.test(music.videoId)
      ? music.videoId
      : parseYouTubeVideoId(music?.sourceUrl);
    if (!music || !autoPhotoMusic || !videoId) {
      if (playbackSource === "Photo") restorePhotoTrack();
      if (music && !videoId) statusMessage = "This photo has no playable YouTube track attached.";
      return;
    }

    if (playbackSource !== "Photo" && !photoRestore) {
      photoRestore = {
        track: current,
        source: playbackSource,
        timeMs: currentMs,
        wasPlaying: playing,
      };
    }

    const track: Track = {
      videoId,
      title: music.title,
      artist: music.artist,
      thumbnail: music.artworkUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      duration: "",
    };
    playbackSource = "Photo";
    if (current?.videoId === videoId) return;

    const canAttemptAudio = Boolean(detail.userGesture || audioEnabled);
    const shouldAutoplay = canAttemptAudio && !explicitlyPaused;
    setTrack(track, shouldAutoplay, (music.startMs || 0) / 1000);
    statusMessage = shouldAutoplay
      ? `Photo soundtrack · ${music.title}`
      : explicitlyPaused
        ? "Playback is paused. Press Play to resume."
        : "Photo track ready. Press Play to enable audio.";
  }

  function restorePhotoTrack() {
    activePhotoId = "";
    const previous = photoRestore;
    photoRestore = null;
    playbackSource = previous?.source || "manual";
    if (!previous?.track) {
      player?.pauseVideo();
      current = null;
      playing = false;
      return;
    }
    const resume = previous.wasPlaying && !explicitlyPaused;
    setTrack(previous.track, resume, previous.timeMs / 1000);
    if (!resume && playerReady && player && activeVideoId === previous.track.videoId) {
      player.pauseVideo();
    }
  }

  function secondsFromDuration(duration: string): number {
    const parts = duration.split(":").map(Number);
    if (parts.some((part) => !Number.isFinite(part))) return 0;
    return parts.reduce((total, part) => total * 60 + part, 0);
  }

  async function resolveDiscordTrack(
    spotify: NonNullable<NonNullable<SiteState["presence"]>["spotify"]>,
    key: string
  ) {
    if (!spotify.song?.trim() || !spotify.artist?.trim()) return;
    automaticSearchController?.abort();
    const controller = new AbortController();
    automaticSearchController = controller;
    try {
      const term = `${spotify.song} ${spotify.artist}`;
      const response = await fetch(`/api/music-search?q=${encodeURIComponent(term)}`, {
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Search returned ${response.status}`);
      if (key !== lastDiscordTrackKey || playbackSource === "Photo" || manualOverride) return;
      const track = matchYouTubeMusicTrack(spotify.song, spotify.artist, data.tracks || []);
      if (!track) {
        if (playbackSource === "Discord") {
          player?.pauseVideo();
          playing = false;
          current = null;
          playbackSource = "manual";
        }
        statusMessage = "No confident YouTube Music match for the current Discord track.";
        return;
      }
      const startedAt = spotify.timestamps?.start;
      const duration = secondsFromDuration(track.duration);
      const startSeconds = getDiscordPlaybackPosition(startedAt, Date.now(), duration) ?? 0;
      playbackSource = "Discord";
      setTrack(track, !explicitlyPaused, startSeconds);
      statusMessage = explicitlyPaused
        ? `Discord track ready · ${track.title}. Press Play to listen.`
        : `Matched from Discord · ${track.title}`;
    } catch (error) {
      if (!controller.signal.aborted) {
        lastDiscordTrackKey = "";
        console.error("Could not match Discord music:", error);
        if (playbackSource === "Discord") {
          player?.pauseVideo();
          playing = false;
          current = null;
          playbackSource = "manual";
        }
        statusMessage = error instanceof Error ? error.message : "Discord music is temporarily unavailable.";
      }
    }
  }

  function choose(track: Track) {
    automaticSearchController?.abort();
    const nextQueue = [...queue.filter((item) => item.videoId !== track.videoId), track];
    queue = nextQueue;
    photoRestore = null;
    activePhotoId = "";
    playbackSource = "manual";
    manualOverride = true;
    explicitlyPaused = false;
    setTrack(track);
    expanded = true;
    statusMessage = "Track ready. Press play when you're ready to listen.";
  }

  function togglePlayback() {
    if (!playerReady || !player) return;
    if (playing) {
      explicitlyPaused = true;
      player.pauseVideo();
    } else {
      explicitlyPaused = false;
      player.playVideo();
    }
  }

  function setPhotoAutoplay(enabled: boolean) {
    autoPhotoMusic = enabled;
    localStorage.setItem("auto-photo-music", String(enabled));
    if (!enabled && playbackSource === "Photo") restorePhotoTrack();
  }

  function setPanelSize(size: PanelSize) {
    minimized = size === "minimized";
    maximized = size === "maximized";
    if (maximized) expanded = true;
    sessionStorage.setItem("music-panel-size", size);
  }

  function moveQueue(direction: -1 | 1) {
    if (!current || queue.length < 2) return;
    const index = queue.findIndex((track) => track.videoId === current?.videoId);
    const next = queue[(index + direction + queue.length) % queue.length];
    if (next) {
      playbackSource = "manual";
      manualOverride = true;
      explicitlyPaused = false;
      setTrack(next, playing);
      statusMessage = playing ? "" : "Track ready. Press play to continue.";
    }
  }

  function initializePlayer(videoId: string) {
    if (!playerHost || player) return;
    const create = () => {
      if (!window.YT || player) return;
      player = new window.YT.Player(playerHost, {
        videoId,
        playerVars: {
          autoplay: 0,
        controls: 0,
        disablekb: 1,
          origin: window.location.origin,
          playsinline: 1,
        },
        events: {
          onReady: () => {
            playerReady = true;
          activeVideoId = current?.videoId || videoId;
            player?.setVolume(Number(volume));
          if (current) {
            if (pendingAutoplay) {
              player?.loadVideoById({
                videoId: current.videoId,
                startSeconds: pendingStartSeconds,
              });
              pendingAutoplay = false;
            } else {
              player?.cueVideoById({
                videoId: current.videoId,
                startSeconds: pendingStartSeconds,
              });
            }
          }
          },
          onStateChange: ({ data }) => {
            playing = data === 1;
            syncProgressFromPlayer();
            if (playing) {
              audioEnabled = true;
              explicitlyPaused = false;
              autoplayBlocked = false;
              sessionStorage.setItem("audio-enabled", "true");
            }
            window.clearInterval(progressTimer);
            if (playing) {
              progressTimer = window.setInterval(() => {
                syncProgressFromPlayer();
              }, 120);
            }
          },
          onAutoplayBlocked: () => {
            autoplayBlocked = true;
            pendingAutoplay = false;
            statusMessage = "Autoplay was blocked. Press Play to start this track.";
          },
          onError: () => {
            playing = false;
            statusMessage = "This track could not be played here.";
          },
        },
      });
    };

    if (window.YT) {
      create();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (existing) {
      const previousCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previousCallback?.();
        create();
      };
      return;
    }
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    window.onYouTubeIframeAPIReady = create;
    script.onerror = () => {
      statusMessage = "The YouTube player could not be loaded.";
    };
    document.head.append(script);
  }

  async function loadLyrics(track: Track) {
    lyricsController?.abort();
    const controller = new AbortController();
    lyricsController = controller;
    lyrics = [];
    lyricsSource = "";
    try {
      const params = new URLSearchParams({ artist: track.artist, song: track.title });
      const response = await fetch(`/api/lyrics?${params}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`Lyrics returned ${response.status}`);
      const data = await response.json();
      let nextLyrics: LyricLine[] = data.lines || [];
      if (typeof data.ttml === "string") {
        const { parseTTML } = await import("@applemusic-like-lyrics/ttml");
        const parsed = parseTTML(data.ttml);
        nextLyrics = normalizeAmllLyrics(parsed, data.hasWordTiming === true);
      }
      if (current?.videoId === track.videoId) {
        lyrics = nextLyrics;
        lyricsSource = data.metadata?.source || "";
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error("Could not load lyrics:", error);
        statusMessage = "Lyrics are temporarily unavailable.";
      }
    }
  }

  function syncProgressFromPlayer() {
    if (!player) return;
    currentMs = Math.max(0, player.getCurrentTime() * 1000);
    durationMs = Math.max(0, player.getDuration() * 1000);
    if (!scrubbing) timeValue = String(currentMs / 1000);
  }

  function seek() {
    const seconds = Number(timeValue);
    if (Number.isFinite(seconds)) {
      player?.seekTo(seconds, true);
      currentMs = seconds * 1000;
      scrubbing = false;
    }
  }

  function activeLine(line: LyricLine): boolean {
    return currentMs >= line.startMs && currentMs <= line.endMs;
  }

  function formatTime(milliseconds: number): string {
    const seconds = Math.floor(milliseconds / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }
</script>

<section
  id="now-playing"
  class={`music-panel${maximized ? " maximized" : ""}${minimized ? " minimized" : ""}`}
  aria-label="Music player"
>
  <div class="music-topline">
    <button class="music-toggle" onclick={() => { minimized = false; expanded = !expanded; }} aria-expanded={expanded}>
      <span class="music-glyph">♫</span>
      {#if current}<span class="track-short">{current.title} · {current.artist}</span>{:else}<span>Music</span>{/if}
    </button>
    <div class="music-actions">
      {#if current}
        <button aria-label={playing ? "Pause" : "Play"} title={playerReady ? undefined : "The YouTube player is loading"} disabled={!playerReady} onclick={togglePlayback}>{playing ? "Ⅱ" : "▶"}</button>
      {/if}
      <PanelControls size={panelSize} onChange={setPanelSize} />
      <button aria-label={expanded ? "Collapse music player" : "Expand music player"} aria-expanded={expanded} onclick={() => { minimized = false; expanded = !expanded; }}>{expanded ? "−" : "+"}</button>
    </div>
  </div>

  <div
    class={current
      ? expanded && !minimized ? "player-host" : "player-host player-compact"
      : "player-host player-hidden"}
    bind:this={playerHost}
  ></div>

  {#if expanded && !minimized}
    <div class="music-content">
      {#if current}
        <div class="current-track">
          <img src={current.thumbnail} alt="" />
          <div><p>{current.title}</p><p class="muted">{current.artist} · {playbackSource}</p></div>
          <div class="queue-controls">
            <button aria-label="Previous track" onclick={() => moveQueue(-1)}>‹</button>
            <button aria-label={playing ? "Pause playback" : "Start playback"} disabled={!playerReady} onclick={togglePlayback}>{playing ? "Pause" : "Play"}</button>
            <button aria-label="Next track" onclick={() => moveQueue(1)}>›</button>
          </div>
        </div>
        <label class="progress-label">
          <span class="visually-hidden">Playback position</span>
          <input type="range" min="0" max={durationMs / 1000 || 0} step="0.25" bind:value={timeValue} onpointerdown={() => (scrubbing = true)} onchange={seek} aria-label="Playback position" />
          <span>{formatTime(currentMs)} / {formatTime(durationMs)}</span>
        </label>
        <label class="volume-label">Volume <input type="range" min="0" max="100" bind:value={volume} oninput={() => { player?.setVolume(Number(volume)); localStorage.setItem("music-volume", volume); }} /></label>
        {#if queue.length > 1}
          <details class="queue-list">
            <summary>Queue · {queue.length}</summary>
            {#each queue as queued (queued.videoId)}
              <button class="queue-item" aria-current={current?.videoId === queued.videoId ? "true" : undefined} onclick={() => { playbackSource = "manual"; manualOverride = true; setTrack(queued, playing); }}>
                <span>{queued.title}</span><small>{queued.artist}</small>
              </button>
            {/each}
          </details>
        {/if}
        <label class="photo-autoplay"><input type="checkbox" checked={autoPhotoMusic} onchange={(event) => setPhotoAutoplay(event.currentTarget.checked)} /> Play photo-associated music automatically</label>
        <button class="lyrics-toggle" aria-expanded={lyricsOpen} onclick={() => (lyricsOpen = !lyricsOpen)}>Lyrics {lyricsOpen ? "−" : "+"}</button>
        {#if lyricsOpen}
          <div class="lyrics-list" aria-live="polite">
            {#if lyricsSource}<p class="lyrics-source">Lyrics · {lyricsSource}</p>{/if}
            {#each lyrics as line (line.id)}
              <div class={`lyric-line${activeLine(line) ? " lyric-current" : ""}${line.isBackground ? " lyric-background" : ""}`}>
                {#if line.words?.length}
                  {#each line.words as word}
                    <span class={currentMs >= word.startMs && currentMs <= word.endMs ? "word-current" : ""}>{word.text}</span>
                  {/each}
                {:else}
                  <span>{line.text}</span>
                {/if}
                {#if line.translation}<small>{line.translation}</small>{/if}
                {#if line.romanization}<small class="lyric-romanization">{line.romanization}</small>{/if}
              </div>
            {:else}
              <p class="muted">No timed lyrics found.</p>
            {/each}
          </div>
        {/if}
      {/if}

      <form class="music-search" onsubmit={search}>
        <label for="music-query">Find a track</label>
        <div><input id="music-query" type="search" bind:value={query} maxlength="120" placeholder="Song or artist" /><button disabled={searching || !query.trim()}>{searching ? "Searching…" : "Search"}</button></div>
      </form>
      {#if statusMessage}<p class="music-message" role="status">{statusMessage}</p>{/if}
      {#if results.length}
        <div class="search-results">
          {#each results as track (track.videoId)}
            <button class="result-row" onclick={() => choose(track)}>
              <img src={track.thumbnail} alt="" loading="lazy" />
              <span><strong>{track.title}</strong><small>{track.artist} · {track.duration}</small></span>
              <span aria-hidden="true">▶</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .music-panel { position: relative; margin: 34px 0 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .music-topline { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 48px; }
  .music-toggle, .music-actions button { padding: 8px 0; border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 12px; }
  .music-toggle { display: flex; align-items: center; gap: 10px; min-width: 0; text-align: left; }
  .music-glyph { color: var(--accent); font-size: 17px; }
  .track-short { overflow: hidden; max-width: 54vw; text-overflow: ellipsis; white-space: nowrap; }
  .music-actions { display: flex; gap: 15px; flex: 0 0 auto; }
  .music-actions button:hover, .music-toggle:hover { color: var(--ink); }
  .music-panel.minimized { position: fixed; z-index: 70; right: 12px; bottom: 12px; width: min(360px, calc(100vw - 24px)); margin: 0; padding: 0 12px; border: 1px solid #444; background: #090909; }
  .player-host { width: min(100%, 560px); min-width: 200px; min-height: 200px; aspect-ratio: 16 / 9; margin: 0 0 18px; background: #111; }
  .player-host :global(iframe) { width: 100%; height: 100%; border: 0; }
  .player-compact { width: 200px; height: 200px; aspect-ratio: auto; margin: 0 0 12px; }
  .player-hidden { display: none; }
  .music-content { padding: 4px 0 20px; }
  .current-track { display: flex; align-items: center; gap: 12px; margin: 0 0 14px; }
  .current-track > img { width: 48px; height: 48px; object-fit: cover; background: #171717; }
  .current-track p { margin: 0 0 4px; font-size: 12px; }
  .current-track .muted { font-size: 11px; }
  .queue-controls { display: flex; align-items: center; gap: 10px; margin-left: auto; }
  .queue-controls button, .lyrics-toggle { padding: 7px; border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; font-size: 11px; }
  .progress-label { display: flex; align-items: center; gap: 12px; color: var(--muted); font-size: 10px; }
  .progress-label input { flex: 1; min-width: 0; accent-color: var(--accent); }
  .volume-label { display: flex; align-items: center; gap: 10px; margin: 12px 0; color: var(--muted); font-size: 11px; }
  .volume-label input { width: 120px; accent-color: var(--accent); }
  .photo-autoplay { display: flex; align-items: center; gap: 8px; margin: 12px 0; color: var(--muted); font-size: 11px; }
  .photo-autoplay input { width: auto; accent-color: var(--accent); }
  .queue-list { margin: 12px 0; color: var(--muted); font-size: 11px; }
  .queue-list summary { cursor: pointer; }
  .queue-item { display: grid; width: 100%; gap: 3px; padding: 8px 0; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; text-align: left; }
  .queue-item[aria-current="true"] { color: var(--accent); }
  .queue-item small { color: var(--muted); }
  .lyrics-toggle { margin: 5px 0 10px; }
  .lyrics-list { max-height: 220px; overflow: auto; padding: 8px 0; }
  .lyric-line { display: grid; gap: 4px; margin: 10px 0; color: #777; font-size: 13px; transition: color .2s; }
  .lyric-line.lyric-current { color: var(--ink); }
  .lyric-line.lyric-background { padding-left: 14px; font-size: 11px; opacity: .8; }
  .lyric-line small { color: var(--muted); font-size: 11px; }
  .lyric-line small.lyric-romanization { opacity: .75; }
  .lyrics-list span.word-current { color: var(--accent); }
  .music-search { display: grid; gap: 8px; margin-top: 16px; }
  .music-search label { color: var(--muted); font-size: 11px; }
  .music-search > div { display: flex; gap: 10px; }
  .music-search input { flex: 1; min-width: 0; padding: 9px 0; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: var(--ink); }
  .music-search button { border: 0; background: none; color: var(--accent); cursor: pointer; font-size: 12px; }
  .music-message { margin: 10px 0 0; color: var(--muted); font-size: 11px; }
  .search-results { display: grid; margin-top: 8px; }
  .result-row { display: flex; align-items: center; gap: 10px; padding: 9px 0; border: 0; border-top: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; text-align: left; }
  .result-row img { width: 38px; height: 38px; object-fit: cover; }
  .result-row span:nth-child(2) { display: grid; flex: 1; min-width: 0; gap: 4px; }
  .result-row strong { overflow: hidden; font-size: 12px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
  .result-row small { color: var(--muted); font-size: 10px; }
  .maximized { position: fixed; z-index: 70; inset: 14px; display: flex; flex-direction: column; overflow: auto; padding: 0 20px 20px; border: 1px solid #444; border-radius: 8px; background: #090909; }
  .maximized .music-content { width: min(100%, 700px); margin: 0 auto; }
  .maximized .player-host { width: min(100%, 700px); margin-right: auto; margin-left: auto; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; }
  @media (max-width: 560px) {
    .maximized { inset: 0; padding: max(8px, env(safe-area-inset-top)) 14px max(8px, env(safe-area-inset-bottom)); border-radius: 0; }
    .music-panel.minimized { right: 8px; bottom: max(8px, env(safe-area-inset-bottom)); width: calc(100vw - 16px); }
    .queue-controls { gap: 6px; }
  }
</style>
