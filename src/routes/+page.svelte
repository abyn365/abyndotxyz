<script lang="ts">
  import { getContext, onMount } from "svelte";
  import Guestbook from "#lib/Guestbook.svelte";
  import PanelControls from "#lib/PanelControls.svelte";
  import type { Activity, Presence, SiteState } from "#lib/site-state";

  type PanelSize = "normal" | "minimized" | "maximized";
  const live = getContext<SiteState>("site-live");
  let sceneSize = $state<"normal" | "minimized" | "maximized">("normal");
  let localTime = $state("");
  let sceneFrame: HTMLIFrameElement;

  onMount(() => {
    const savedSize = sessionStorage.getItem("home-scene-size");
    if (savedSize === "normal" || savedSize === "minimized" || savedSize === "maximized") {
      sceneSize = savedSize;
    }
    const updateTime = () => {
      localTime = new Intl.DateTimeFormat("en", {
        timeZone: live.weather?.timezone || "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date());
    };

    updateTime();
    const clockTimer = window.setInterval(updateTime, 60_000);
    return () => {
      window.clearInterval(clockTimer);
    };
  });

  function setSceneSize(size: PanelSize) {
    sceneSize = size;
    sessionStorage.setItem("home-scene-size", size);
  }

  function sendSceneState() {
    sceneFrame?.contentWindow?.postMessage(
      {
        type: "tugu-scene-state",
        visible: sceneSize !== "minimized",
        presence: {
          status: live.presence?.status || "offline",
          connection: live.presence
            ? live.presenceError ? "stale" : "live"
            : live.presenceError ? "unavailable" : "connecting",
          activity: live.presence?.activityDescription || null,
        },
        weather: live.weather
          ? {
              weatherCode: live.weather.weatherCode,
              description: live.weather.weatherDescription,
              timezone: live.weather.timezone,
            }
          : null,
      },
      window.location.origin
    );
  }

  $effect(() => {
    live.presence;
    live.presenceError;
    live.weather;
    sceneSize;
    sendSceneState();
  });

  function activityDescription(activity: Activity): string {
    const action = {
      0: "Playing",
      1: "Streaming",
      2: "Listening to",
      3: "Watching",
      5: "Competing in",
    }[activity.type ?? -1] || "Using";
    const subject = activity.details || activity.name;
    return `${action} ${subject}${activity.state ? ` · ${activity.state}` : ""}`;
  }

  function statusLabel(status?: Presence["status"]): string {
    return {
      online: "Online",
      idle: "Idle",
      dnd: "Do not disturb",
      offline: "Offline",
    }[status || "offline"];
  }
</script>

<svelte:head>
  <title>Abyan — developer & maker</title>
  <meta
    name="description"
    content="Abyan is a student developer in Indonesia. A home for work, writing, photographs, and small experiments."
  />
</svelte:head>

<section class="intro">
  <p class="eyebrow">Developer · Indonesia</p>
  <h1>Hi, I’m Abyan.</h1>
  <p class="intro-copy">
    I build small things for the web, write about what I learn, and collect
    moments along the way.
  </p>
  <div class="text-links" aria-label="Find me">
    <a href="/github">GitHub ↗</a>
    <a href="/discord">Discord ↗</a>
    <a href="mailto:yanb@waifu.club">Email ↗</a>
  </div>
</section>

<section
  class={`scene-panel${sceneSize === "maximized" ? " panel-maximized" : ""}${sceneSize === "minimized" ? " panel-minimized" : ""}`}
  aria-labelledby="scene-title"
>
  <div class="panel-heading">
    <div>
      <h2 id="scene-title">A little view of Yogyakarta</h2>
      <p class="muted">A live pixel scene, shaped by local time and weather.</p>
    </div>
    <PanelControls size={sceneSize} onChange={setSceneSize} />
  </div>
  <div class="scene-viewport" inert={sceneSize === "minimized"}>
    <iframe
      class="scene-frame"
      src="/tugu-yogyakarta.html"
      title="Live pixel-art scene of Yogyakarta"
      loading="lazy"
      allow="fullscreen"
      bind:this={sceneFrame}
      onload={sendSceneState}
    ></iframe>
  </div>
  {#if sceneSize === "minimized"}
    <button class="scene-restore" onclick={() => setSceneSize("normal")}>
      Scene minimized — restore
    </button>
  {/if}
</section>

<section class="now-section" id="live-status" aria-labelledby="live-status-title">
  <div class="section-heading">
    <h2 id="live-status-title">Right now</h2>
    <span class="live-indicator"><i></i> Live</span>
  </div>
  <div class="now-grid">
    <div>
      <p class="eyebrow">Discord</p>
      {#if !live.presence && live.presenceError}
        <p class="muted">Presence is temporarily unavailable.</p>
      {:else if !live.presence}
        <p class="muted">Checking presence…</p>
      {:else}
        <p class="presence-state">
          <span class="status-dot status-{live.presence.status}"></span>
          {statusLabel(live.presence.status)}
          {#if live.presence.activeDevice}<span class="muted">· {live.presence.activeDevice}</span>{/if}
        </p>
        {#if live.presence.spotify}
          <p>
            Listening to <strong>{live.presence.spotify.song || "music"}</strong>
            {#if live.presence.spotify.artist}<span class="muted">· {live.presence.spotify.artist}</span>{/if}
          </p>
        {/if}
        {#each live.presence.activities || [] as activity}
          <p>{activityDescription(activity)}</p>
        {/each}
        {#if !live.presence.spotify && !live.presence.activities?.length}
          <p class="muted">No active activities.</p>
        {/if}
      {/if}
    </div>
    <div>
      <p class="eyebrow">Yogyakarta</p>
      {#if live.weatherError}
        <p class="muted">Weather is temporarily unavailable.</p>
      {:else if live.weather}
        <p>
          {live.weather.weatherDescription || "Current conditions"}
          {#if typeof live.weather.temperature === "number"} · {Math.round(live.weather.temperature)}°C{/if}
        </p>
      {:else}
        <p class="muted">Checking local conditions…</p>
      {/if}
      <p class="muted">{localTime || "—"} WIB</p>
    </div>
  </div>
</section>

<section class="home-links" aria-label="Explore the site">
  <a href="/blog"><span>Writing</span><span class="muted">Notes, ideas, and things learned</span><b>↗</b></a>
  <a href="/photos"><span>Photos</span><span class="muted">Places and details worth keeping</span><b>↗</b></a>
  <a href="/uses"><span>Uses</span><span class="muted">Tools and services in my setup</span><b>↗</b></a>
</section>

<Guestbook />
