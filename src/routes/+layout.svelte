<script lang="ts">
  import { onMount, setContext } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { copy, type SiteLanguage } from "#lib/i18n";
  import type { Presence, SiteState, Weather } from "#lib/site-state";
  import { getTooltipPosition } from "#lib/tooltip-position";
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

  onMount(() => {
    const interactiveSelector = "a[href],button:not(:disabled),input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[role=button],[tabindex]:not([tabindex='-1'])";
    const tooltip = document.createElement("div");
    tooltip.id = "site-tooltip";
    tooltip.className = "site-tooltip";
    tooltip.setAttribute("role", "tooltip");
    tooltip.hidden = true;
    document.body.append(tooltip);
    let activeTooltipTarget: HTMLElement | null = null;
    let pointerPosition: { x: number; y: number } | null = null;
    let touchTooltipTimer = 0;
    let touchTooltipDismissTimer = 0;
    let pendingTouchTooltip: { target: HTMLElement; x: number; y: number } | null = null;
    let lastTouchAt = 0;

    const hideTooltip = () => {
      if (activeTooltipTarget) {
        const descriptions = activeTooltipTarget.getAttribute("aria-describedby")
          ?.split(/\s+/)
          .filter((id) => id && id !== tooltip.id) || [];
        if (descriptions.length) activeTooltipTarget.setAttribute("aria-describedby", descriptions.join(" "));
        else activeTooltipTarget.removeAttribute("aria-describedby");
      }
      activeTooltipTarget = null;
      tooltip.hidden = true;
    };
    const positionTooltip = () => {
      if (!activeTooltipTarget || tooltip.hidden) return;
      const target = activeTooltipTarget.getBoundingClientRect();
      const box = tooltip.getBoundingClientRect();
      if (pointerPosition) {
        const position = getTooltipPosition(
          pointerPosition.x,
          pointerPosition.y,
          box.width,
          box.height,
          window.innerWidth,
          window.innerHeight,
        );
        tooltip.style.left = `${position.left}px`;
        tooltip.style.top = `${position.top}px`;
      } else {
        const left = Math.max(8, Math.min(window.innerWidth - box.width - 8, target.left + (target.width - box.width) / 2));
        const maxTop = Math.max(8, window.innerHeight - box.height - 8);
        const top = target.top - box.height - 8 < 8
          ? Math.min(maxTop, target.bottom + 8)
          : Math.min(maxTop, target.top - box.height - 8);
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
      }
    };
    const showTooltip = (target: HTMLElement) => {
      if (!target.dataset.tooltip) {
        hideTooltip();
        return;
      }
      if (activeTooltipTarget !== target) {
        hideTooltip();
        activeTooltipTarget = target;
        const descriptions = target.getAttribute("aria-describedby")?.split(/\s+/).filter(Boolean) || [];
        if (!descriptions.includes(tooltip.id)) {
          target.setAttribute("aria-describedby", [...descriptions, tooltip.id].join(" "));
        }
      }
      tooltip.textContent = target.dataset.tooltip;
      tooltip.hidden = false;
      positionTooltip();
    };
    const addTooltip = (element: HTMLElement) => {
      if (element.dataset.tooltip && element.dataset.generatedTooltip !== "true") {
        element.removeAttribute("title");
        return;
      }
      const existingTitle = element.title && element.dataset.generatedTooltip !== "true"
        ? element.title
        : "";
      const ariaLabel = element.getAttribute("aria-label");
      const ariaValue = element.getAttribute("aria-valuetext");
      const labelledBy = element.getAttribute("aria-labelledby")
        ?.split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || "")
        .join(" ");
      const formLabels =
        element instanceof HTMLInputElement ||
        element instanceof HTMLSelectElement ||
        element instanceof HTMLTextAreaElement
          ? Array.from(element.labels || []).map((label) => label.textContent || "").join(" ")
          : "";
      const imageAlt = element.querySelector("img[alt]")?.getAttribute("alt");
      const inputValue =
        element instanceof HTMLInputElement && ["button", "submit", "reset"].includes(element.type)
          ? element.value
          : "";
      const labelSource =
        existingTitle ||
        ariaLabel ||
        labelledBy ||
        formLabels ||
        element.getAttribute("placeholder") ||
        inputValue ||
        imageAlt ||
        element.textContent ||
        (element instanceof HTMLAnchorElement
          ? localeState.language === "id" ? "Buka tautan" : "Open link"
          : localeState.language === "id" ? "Tombol" : "Button");
      const label = (ariaValue && labelSource ? `${labelSource}: ${ariaValue}` : labelSource)
        ?.replace(/\s+/g, " ").trim().slice(0, 120);
      if (label && element.dataset.tooltip !== label) {
        element.dataset.tooltip = label;
        element.dataset.generatedTooltip = "true";
        element.removeAttribute("title");
        if (activeTooltipTarget === element) showTooltip(element);
      }
    };
    const scanTooltips = (root: ParentNode) => {
      if (root instanceof HTMLElement && root.matches(interactiveSelector)) addTooltip(root);
      root.querySelectorAll<HTMLElement>(interactiveSelector).forEach(addTooltip);
    };
    scanTooltips(document.body);
    const getControl = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>(interactiveSelector) : null;
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const control = getControl(event.target);
      if (control?.dataset.tooltip) {
        pointerPosition = { x: event.clientX, y: event.clientY };
        showTooltip(control);
      } else if (activeTooltipTarget) {
        pointerPosition = null;
        hideTooltip();
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") {
        if (pendingTouchTooltip && Math.hypot(
          event.clientX - pendingTouchTooltip.x,
          event.clientY - pendingTouchTooltip.y,
        ) > 10) {
          window.clearTimeout(touchTooltipTimer);
          pendingTouchTooltip = null;
        }
        return;
      }
      const control = getControl(event.target);
      if (!control?.dataset.tooltip) return;
      pointerPosition = { x: event.clientX, y: event.clientY };
      if (activeTooltipTarget !== control) showTooltip(control);
      else positionTooltip();
    };
    const onPointerOut = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const source = getControl(event.target);
      if (source !== activeTooltipTarget) return;
      const destination = getControl(event.relatedTarget);
      if (destination === source) return;
      if (destination?.dataset.tooltip) {
        pointerPosition = { x: event.clientX, y: event.clientY };
        showTooltip(destination);
      } else {
        pointerPosition = null;
        hideTooltip();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      lastTouchAt = Date.now();
      window.clearTimeout(touchTooltipTimer);
      window.clearTimeout(touchTooltipDismissTimer);
      pendingTouchTooltip = null;
      pointerPosition = null;
      const control = getControl(event.target);
      if (!control?.dataset.tooltip) {
        hideTooltip();
        return;
      }
      hideTooltip();
      pendingTouchTooltip = { target: control, x: event.clientX, y: event.clientY };
      touchTooltipTimer = window.setTimeout(() => {
        if (pendingTouchTooltip?.target !== control) return;
        pendingTouchTooltip = null;
        showTooltip(control);
        touchTooltipDismissTimer = window.setTimeout(() => {
          if (activeTooltipTarget === control) hideTooltip();
        }, 2200);
      }, 500);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !pendingTouchTooltip) return;
      window.clearTimeout(touchTooltipTimer);
      pendingTouchTooltip = null;
    };
    const onPointerCancel = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      window.clearTimeout(touchTooltipTimer);
      window.clearTimeout(touchTooltipDismissTimer);
      pendingTouchTooltip = null;
      if (activeTooltipTarget) hideTooltip();
    };
    const onKeyDown = () => {
      lastTouchAt = 0;
    };
    const onFocusIn = (event: FocusEvent) => {
      if (Date.now() - lastTouchAt < 800) return;
      const control = getControl(event.target);
      if (control?.dataset.tooltip) showTooltip(control);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!activeTooltipTarget?.contains(event.target as Node)) return;
      const destination = getControl(event.relatedTarget);
      if (destination?.dataset.tooltip) showTooltip(destination);
      else {
        pointerPosition = null;
        hideTooltip();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerCancel);
    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("scroll", positionTooltip, true);
    window.addEventListener("resize", positionTooltip);
    const tooltipObserver = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes" && record.target instanceof HTMLElement) {
          addTooltip(record.target);
        } else if (record.type === "characterData") {
          const control = record.target.parentElement?.closest<HTMLElement>(interactiveSelector);
          if (control) addTooltip(control);
        }
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement) scanTooltips(node);
        }
      }
    });
    tooltipObserver.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["aria-label", "aria-labelledby", "aria-valuetext", "placeholder", "title", "disabled", "type", "href", "role", "tabindex"],
    });
    try {
      const savedLanguage = localStorage.getItem("site-language");
      if (savedLanguage === "en" || savedLanguage === "id") {
        localeState.language = savedLanguage;
      }
    } catch (error) {
      console.warn("Could not read site language preference:", error);
    }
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
      tooltipObserver.disconnect();
      window.clearTimeout(touchTooltipTimer);
      window.clearTimeout(touchTooltipDismissTimer);
      hideTooltip();
      tooltip.remove();
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerCancel);
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("scroll", positionTooltip, true);
      window.removeEventListener("resize", positionTooltip);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(presenceTimer);
      window.clearInterval(weatherTimer);
    };
  });

  $effect(() => {
    document.documentElement.lang = localeState.language;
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
