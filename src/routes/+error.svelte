<script lang="ts">
  import { getContext } from "svelte";
  import { page } from "$app/state";
  import { copy, type SiteLocaleContext } from "#lib/i18n";

  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
</script>

<svelte:head>
  <title>{page.status === 404 ? text.notFoundTitle : text.somethingWentWrong} — Abyan</title>
</svelte:head>

<section class="page-intro">
  <p class="eyebrow">{page.status}</p>
  <h1>{page.status === 404 ? text.notFoundTitle : text.somethingWentWrong}</h1>
  <a href="/">{text.backHome} ↗</a>
</section>
