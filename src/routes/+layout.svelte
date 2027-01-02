<script lang="ts">
  import { onMount, setContext } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { copy, type SiteLanguage } from "#lib/i18n";
  import type { Presence, SiteState, Weather } from "#lib/site-state";
  import { initSiteTooltip, type SiteTooltipController } from "#lib/site-tooltip";
  import "#lib/site.css";

  let { children } = $props();
  const localeState = $state({ language: "en" as SiteLanguage });
  const locale = {
    state: localeState,
    setLanguage(language: SiteLanguage) {
      localeState.language = language;
      try {
        localStorage.setItem("site-language", language);
      } catch (error) {
        console.warn("Could not save site language preference:", error);
      }
    },
  };
  setContext("site-locale", locale);
  let text = $derived(copy[localeState.language]);
  const live = $state<SiteState>({
    presence: null,
    presenceUpdatedAt: 0,
    presenceError: false,
    weather: null,
    weatherError: false,
  });
  setContext("site-live", live);

  let tooltipController: SiteTooltipController | null = null;

  onMount(() => {
    try {
      const savedLanguage = localStorage.getItem("site-language");
      if (savedLanguage === "en" || savedLanguage === "id") {
        localeState.language = savedLanguage;
      }
    } catch (error) {
      console.warn("Could not read site language preference:", error);
    }

    tooltipController = initSiteTooltip({
      getLanguage: () => localeState.language,
    });

    let active = true;
    const refreshPresence = async () => {
      if (!active || document.visibilityState === "hidden") return;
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
      if (!active || document.visibilityState === "hidden") return;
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

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshPresence();
        void refreshWeather();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    onVisibilityChange();
    const presenceTimer = window.setInterval(refreshPresence, 30_000);
    const weatherTimer = window.setInterval(refreshWeather, 10 * 60_000);
    return () => {
      active = false;
      tooltipController?.destroy();
      tooltipController = null;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(presenceTimer);
      window.clearInterval(weatherTimer);
    };
  });

  $effect(() => {
    const lang = localeState.language;
    document.documentElement.lang = lang;
    tooltipController?.refresh();
  });

  afterNavigate(({ to }) => {
    tooltipController?.hide();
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
    <div class="header-actions">
      <nav aria-label="Main navigation">
        <a href="/blog">{text.navWriting}</a>
        <a href="/photos">{text.navPhotos}</a>
        <a href="/uses">{text.navUses}</a>
      </nav>
      <button
        class="language-switch"
        type="button"
        role="switch"
        aria-checked={localeState.language === "id"}
        aria-label={localeState.language === "en"
          ? "Language: English. Switch to Indonesian"
          : "Bahasa: Indonesia. Beralih ke bahasa Inggris"}
        onclick={() => locale.setLanguage(localeState.language === "en" ? "id" : "en")}
      >
        <span class={{ active: localeState.language === "en" }}>EN</span>
        <span class="language-separator" aria-hidden="true">/</span>
        <span class={{ active: localeState.language === "id" }}>ID</span>
      </button>
    </div>
  </header>
  <main id="site-content">
    {@render children()}
  </main>
  <footer class="site-footer">
    <span>{text.footerPlace}</span>
    <a href="https://github.com/abyn365/abyndotxyz">{text.footerSource} ↗</a>
    <a href="https://github.com/abyn365/abyndotxyz/blob/main/LICENSE">{text.footerLicense}</a>
    <a href="mailto:yanb@waifu.club">{text.footerContact} ↗</a>
  </footer>
</div>