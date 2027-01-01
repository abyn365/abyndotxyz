<script lang="ts">
  import { onMount } from "svelte";
  import { NEXT_PUBLIC_TURNSTILE_SITE_KEY } from "$app/env/public";

  let { onToken }: { onToken: (token: string) => void } = $props();
  let container: HTMLDivElement;
  let message = $state("");

  onMount(() => {
    if (!NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
      message = "Turnstile is not configured for this site.";
      return;
    }

    let widgetId: string | number | undefined;
    let script = document.querySelector<HTMLScriptElement>(
      'script[src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"]'
    );
    const ownsScript = !script;
    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      document.head.append(script);
    }

    const render = () => {
      if (!window.turnstile) {
        message = "Security check did not load. Refresh and try again.";
        return;
      }
      widgetId = window.turnstile.render(container, {
        sitekey: NEXT_PUBLIC_TURNSTILE_SITE_KEY,
        callback: onToken,
        "expired-callback": () => onToken(""),
        "error-callback": () => {
          onToken("");
          message = "Security check failed. Please try again.";
        },
      });
    };

    const loaded = () => render();
    script.addEventListener("load", loaded, { once: true });
    if (window.turnstile) render();

    return () => {
      script?.removeEventListener("load", loaded);
      if (widgetId !== undefined) window.turnstile?.remove(widgetId);
      if (ownsScript) script?.remove();
    };
  });
</script>

<div class="turnstile" bind:this={container} aria-label="Security verification"></div>
{#if message}<p class="turnstile-message" role="status">{message}</p>{/if}

<style>
  .turnstile { min-height: 65px; }
  .turnstile-message { margin: 0; color: var(--muted); font-size: 12px; }
</style>
