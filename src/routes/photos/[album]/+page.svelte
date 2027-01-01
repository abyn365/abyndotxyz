<script lang="ts">
  import PhotoGallery from "#lib/PhotoGallery.svelte";
  import { page } from "$app/state";
</script>

<svelte:head>
  <title>{page.params.album} — Photos — Abyan</title>
</svelte:head>

<PhotoGallery albumSlug={page.params.album} />
