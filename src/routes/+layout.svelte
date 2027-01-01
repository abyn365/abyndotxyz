<script lang="ts">
  import { onMount, setContext } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import MusicPlayer from "#lib/MusicPlayer.svelte";
  import type { Presence, SiteState, Weather } from "#lib/site-state";
  import "#lib/site.css";

  let { children } = $props();
  const live = $state<SiteState>({
    presence: null,
    presenceUpdatedAt: 0,
    presenceError: false,
    weather: null,
    weatherError: false,
  });
  setContext("site-live", live);

  onMount(() => {
    let active = true;
    const refreshPresence = async () => {
      try {
        const response = await fetch("/api/discord-status", { cache: "no-store" });
        if (!response.ok) throw new Error(`Discord status returned ${response.status}`);
        const data = (await response.json()) as Presence;
        if (active) {
          live.presence = data;
          live.presenceUpdatedAt = Date.now();
          live.presenceError = false;
        }
      } catch (error) {
        console.error("Could not load Discord presence:", error);
        if (active) {
          live.presenceError = true;
          if (Date.now() - live.presenceUpdatedAt > 120_000) live.presence = null;
        }
      }
    };
    const refreshWeather = async () => {
      try {
        const response = await fetch("/api/weather");
        if (!response.ok) throw new Error(`Weather returned ${response.status}`);
        const data = (await response.json()) as Weather;
        if (active) {
          live.weather = data;
          live.weatherError = false;
        }
      } catch (error) {
        console.error("Could not load local weather:", error);
        if (active) live.weatherError = true;
      }
    };

    void refreshPresence();
    void refreshWeather();
    const presenceTimer = window.setInterval(refreshPresence, 30_000);
    const weatherTimer = window.setInterval(refreshWeather, 10 * 60_000);
    return () => {
      active = false;
      window.clearInterval(presenceTimer);
      window.clearInterval(weatherTimer);
    };
  });

  afterNavigate(({ to }) => {
    const path = to?.url.pathname ?? window.location.pathname;
    fetch("/api/security/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
      keepalive: true,
    }).catch((error) => console.error("Failed to record site visit:", error));
  });
</script>

<svelte:head>
  <title>Abyan — diri.pp.ua</title>
  <meta
    name="description"
    content="Abyan is a student developer from Indonesia building small things for the web."
  />
  <meta name="author" content="Abyan" />
  <meta property="og:title" content="Abyan, student developer" />
  <meta property="og:description" content="Building things from Indonesia." />
  <meta property="og:image" content="https://diri.pp.ua/api/og" />
  <meta property="og:url" content="https://diri.pp.ua" />
  <meta property="og:type" content="website" />
</svelte:head>

<div class="site-frame">
  <a class="skip-link" href="#site-content">Skip to content</a>
  <header class="site-header">
    <a class="wordmark" href="/" aria-label="Abyan home">abyn</a>
    <nav aria-label="Main navigation">
      <a href="/blog">Writing</a>
      <a href="/photos">Photos</a>
      <a href="/uses">Uses</a>
    </nav>
  </header>
  <main id="site-content">
    {@render children()}
  </main>
  <MusicPlayer />
  <footer class="site-footer">
    <span>Yogyakarta, Indonesia</span>
    <a href="https://github.com/abyn365/abyndotxyz">Source code ↗</a>
    <a href="https://github.com/abyn365/abyndotxyz/blob/main/LICENSE">License</a>
    <a href="mailto:yanb@waifu.club">Say hello ↗</a>
  </footer>
</div>
