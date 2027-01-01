<script lang="ts">
  import { getContext } from "svelte";
  import PhotoGallery from "#lib/PhotoGallery.svelte";
  import { page } from "$app/state";
  import { copy, type SiteLocaleContext } from "#lib/i18n";

  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
</script>

<svelte:head>
  <title>{page.params.album} — {text.photosTitle} — Abyan</title>
</svelte:head>

<PhotoGallery albumSlug={page.params.album} />
