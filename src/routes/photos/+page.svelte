<script lang="ts">
  import { getContext } from "svelte";
  import { copy, type SiteLocaleContext } from "#lib/i18n";
  import PhotoGallery from "#lib/PhotoGallery.svelte";

  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
</script>

<svelte:head>
  <title>{text.photosTitle} — Abyan</title>
  <meta name="description" content={text.photosIntro} />
</svelte:head>

<PhotoGallery />
