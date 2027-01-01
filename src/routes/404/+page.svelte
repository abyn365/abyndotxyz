<script lang="ts">
  import { getContext } from "svelte";
  import { copy, type SiteLocaleContext } from "#lib/i18n";

  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
</script>

<svelte:head>
  <title>{text.notFoundTitle} — Abyan</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<section class="page-intro">
  <p class="eyebrow">404</p>
  <h1>{text.notFoundTitle}</h1>
  <a href="/">{text.backHome} ↗</a>
</section>
