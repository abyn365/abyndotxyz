<script lang="ts">
  import { getContext, onMount, tick } from "svelte";
  import { copy, type SiteLocaleContext } from "#lib/i18n";
  import PanelControls from "./PanelControls.svelte";
  import { getPhotoSwipeDirection } from "./photo-viewer";
  import {
    buildPhotoGalleryItems,
    type GalleryAlbum,
    type GalleryPhoto,
  } from "./photo-gallery";

  type PanelSize = "normal" | "minimized" | "maximized";

  let { albumSlug = "" }: { albumSlug?: string } = $props();
  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
  let photos = $state<GalleryPhoto[]>([]);
  let albums = $state<GalleryAlbum[]>([]);
  let selected = $state<GalleryPhoto | null>(null);
  let loadError = $state("");
  let loading = $state(true);
  let viewerSize = $state<PanelSize>("normal");
  let viewerElement = $state<HTMLDivElement>();
  let lastFocusedElement: HTMLElement | null = null;
  let openedFromGallery = false;
  let touchStart: { x: number; y: number } | null = null;
  let album = $derived(albums.find((item) => item.slug === albumSlug));
  let visiblePhotos = $derived(
    albumSlug
      ? photos.filter((photo) => photo.album?.trim() === album?.name)
      : photos.filter((photo) => !photo.album?.trim())
  );
  let galleryItems = $derived(
    albumSlug
      ? visiblePhotos.map((photo) => ({ type: "photo" as const, photo }))
      : buildPhotoGalleryItems(photos, albums)
  );

  function syncHash() {
    const previous = selected;
    let id = "";
    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      selected = null;
      openedFromGallery = false;
      return;
    }
    selected = visiblePhotos.find((photo) => photo.id === id) || null;
    if (previous?.id !== selected?.id) openedFromGallery = false;
    if (!selected) openedFromGallery = false;
    if (selected) scrollToPhoto(selected.id);
  }

  function setViewerSize(size: PanelSize) {
    viewerSize = size;
    sessionStorage.setItem("photo-viewer-size", size);
  }

  function scrollToPhoto(id: string) {
    void tick().then(() => {
      requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }

  function openPhoto(photo: GalleryPhoto) {
    lastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openedFromGallery = true;
    selected = photo;
    window.history.pushState(null, "", `${window.location.pathname}${window.location.search}#${encodeURIComponent(photo.id)}`);
    void tick().then(() => viewerElement?.focus());
  }

  function closePhoto() {
    if (selected) {
      lastFocusedElement ||= document.getElementById(selected.id);
    }
    selected = null;
    void tick().then(() => lastFocusedElement?.focus());
    lastFocusedElement = null;
    if (openedFromGallery) {
      openedFromGallery = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  }

  function navigatePhoto(direction: "left" | "right") {
    const index = visiblePhotos.findIndex((photo) => photo.id === selected?.id);
    if (index < 0 || visiblePhotos.length < 2) return;
    const offset = direction === "left" ? 1 : -1;
    const next = visiblePhotos[(index + offset + visiblePhotos.length) % visiblePhotos.length];
    if (!next) return;
    selected = next;
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${encodeURIComponent(selected.id)}`);
  }

  function onTouchEnd(event: TouchEvent) {
    if (!selected || !touchStart) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const direction = getPhotoSwipeDirection(touch.clientX - touchStart.x, touch.clientY - touchStart.y, viewerSize === "maximized");
    touchStart = null;
    if (direction) navigatePhoto(direction);
  }

  onMount(() => {
    let active = true;
    const savedSize = sessionStorage.getItem("photo-viewer-size");
    if (savedSize === "normal" || savedSize === "minimized" || savedSize === "maximized") {
      viewerSize = savedSize;
    }
    const load = async () => {
      try {
        const [photoResponse, albumResponse] = await Promise.all([
          fetch("/api/photos"),
          fetch("/api/albums"),
        ]);
        if (!photoResponse.ok || !albumResponse.ok) throw new Error("Could not load photo archive.");
        const photoData = await photoResponse.json();
        const albumData = await albumResponse.json();
        if (!active) return;
        photos = photoData.photos || [];
        albums = albumData.albums || [];
        if (albumSlug && !albums.some((item) => item.slug === albumSlug)) {
          loadError = text.albumNotFound;
        }
        syncHash();
      } catch (error) {
        console.error("Could not load photo archive:", error);
        if (active) loadError = text.photosUnavailable;
      } finally {
        if (active) loading = false;
      }
    };
    void load();
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("popstate", syncHash);
    return () => {
      active = false;
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("popstate", syncHash);
    };
  });
</script>

<section class="page-intro">
  <h1>{album?.name || text.photosTitle}</h1>
  <p class="intro-copy">{album ? text.albumIntro : text.photosIntro}</p>
</section>

{#if albumSlug && album}
  <a class="back-link" href="/photos">{text.allAlbums}</a>
{/if}

{#if loading}
  <p class="muted">{text.loadingPhotos}</p>
{:else if loadError}
  <p role="status" class="muted">{loadError}</p>
{:else}
  {#if galleryItems.length}
    <div class="photo-grid">
      {#each galleryItems as item (item.type === "album" ? `album:${item.album.slug}` : `photo:${item.photo.id}`)}
        {#if item.type === "album"}
          <a
            class="album-tile"
            href={`/photos/${encodeURIComponent(item.album.slug)}`}
            aria-label={`${item.album.name}, ${item.photoCount} ${text.photographs}`}
          >
            <span class={`album-preview album-preview--${item.previewPhotos.length}`} aria-hidden="true">
              {#each item.previewPhotos as photo (photo.id)}
                <img src={photo.url} alt="" loading="lazy" />
              {/each}
            </span>
            <span class="album-caption">
              <span><strong>{item.album.name}</strong><small>{item.photoCount} {text.photographs}</small></span>
              <span aria-hidden="true">↗</span>
            </span>
          </a>
        {:else}
          <a
            id={item.photo.id}
            class="photo-tile"
            href="#{encodeURIComponent(item.photo.id)}"
            onclick={(event) => { event.preventDefault(); openPhoto(item.photo); }}
            aria-label={`${text.viewPhoto}: ${item.photo.description || text.photosTitle}`}
          >
            <img src={item.photo.url} alt={item.photo.description || text.photosTitle} loading="lazy" style={`aspect-ratio:${Math.max(0.5, Math.min(2.5, item.photo.aspectRatio || 1))}`} />
          </a>
        {/if}
      {/each}
    </div>
  {:else}
    <p class="muted">{text.noPhotos}</p>
  {/if}
{/if}

{#if selected}
  <div
    class={`photo-viewer${viewerSize === "maximized" ? " viewer-expanded" : ""}${viewerSize === "minimized" ? " viewer-minimized" : ""}`}
    role="dialog"
    aria-modal="true"
    aria-label={text.viewPhoto}
    tabindex="-1"
    bind:this={viewerElement}
    ontouchstart={(event) => {
      if (event.touches.length === 1) touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }}
    ontouchend={onTouchEnd}
    onkeydown={(event) => {
      if (event.key === "Escape") closePhoto();
      if (event.key === "ArrowRight") navigatePhoto("left");
      if (event.key === "ArrowLeft") navigatePhoto("right");
    }}
  >
    <div class="viewer-toolbar">
      <p>{selected.description || text.photosTitle}{#if selected.album}<span class="muted"> · {selected.album}</span>{/if}</p>
      <div>
        {#if visiblePhotos.length > 1}
          <button class="quiet-button" aria-label={text.previousPhoto} onclick={() => navigatePhoto("right")}>←</button>
          <button class="quiet-button" aria-label={text.nextPhoto} onclick={() => navigatePhoto("left")}>→</button>
        {/if}
        <PanelControls size={viewerSize} onChange={setViewerSize} />
        <button class="quiet-button" aria-label={text.closeViewer} onclick={closePhoto}>×</button>
      </div>
    </div>
    <img class="viewer-image" src={selected.url} alt={selected.description || text.photosTitle} />
  </div>
{/if}

<style>
  .page-intro { padding-bottom: 25px; }
  .back-link { display: inline-block; margin-bottom: 22px; color: var(--muted); font-size: 12px; }
  .photo-grid { columns: 3 220px; column-gap: 12px; }
  .photo-tile { position: relative; display: block; break-inside: avoid; margin: 0 0 12px; overflow: hidden; background: #171717; }
  .photo-tile img { display: block; width: 100%; height: auto; object-fit: cover; transition: opacity .2s ease; }
  .photo-tile:hover img { opacity: .8; }
  .album-tile { position: relative; display: block; break-inside: avoid; margin: 0 0 12px; overflow: hidden; color: inherit; background: #171717; text-decoration: none; }
  .album-preview { display: grid; aspect-ratio: 4 / 3; grid-template: repeat(2, minmax(0, 1fr)) / repeat(2, minmax(0, 1fr)); gap: 2px; }
  .album-preview img { display: block; width: 100%; height: 100%; min-width: 0; min-height: 0; object-fit: cover; transition: opacity .2s ease; }
  .album-preview--1 img:first-child { grid-area: 1 / 1 / -1 / -1; }
  .album-preview--2 { aspect-ratio: 3 / 2; grid-template-rows: 1fr; }
  .album-preview--3 img:first-child { grid-row: 1 / span 2; }
  .album-tile:hover .album-preview img { opacity: .82; }
  .album-caption { position: absolute; inset: auto 0 0; display: flex; align-items: end; justify-content: space-between; gap: 12px; padding: 28px 12px 10px; color: #fff; background: linear-gradient(transparent, #000c); }
  .album-caption > span:first-child { display: grid; gap: 3px; min-width: 0; }
  .album-caption strong { overflow: hidden; font-size: 13px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .album-caption small { color: #e3e3e3; font-size: 11px; }
  .album-caption > span:last-child { flex: 0 0 auto; color: #e3e3e3; }
  .photo-viewer { position: fixed; z-index: 60; inset: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 14px; padding: max(14px, env(safe-area-inset-top)) 18px max(14px, env(safe-area-inset-bottom)); background: #080808f5; }
  .viewer-expanded { padding: 22px clamp(22px, 8vw, 120px); }
  .viewer-minimized { inset: auto 12px 12px auto; display: block; width: min(420px, calc(100vw - 24px)); padding: 0 12px; border: 1px solid var(--line); background: #090909; }
  .viewer-minimized .viewer-image { display: none; }
  .viewer-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 20px; }
  .viewer-toolbar p { margin: 0; font-size: 13px; }
  .viewer-toolbar > div { display: flex; gap: 8px; }
  .viewer-image { width: 100%; height: 100%; min-height: 0; object-fit: contain; }
</style>
