<script lang="ts">
  import { page } from "$app/state";
</script>

<svelte:head>
  <title>{page.status === 404 ? "Not found" : "Something went wrong"} — Abyan</title>
</svelte:head>

<section class="page-intro">
  <p class="eyebrow">{page.status}</p>
  <h1>{page.status === 404 ? "This page isn't here." : "Something went wrong."}</h1>
  <a href="/">Back home ↗</a>
</section>
