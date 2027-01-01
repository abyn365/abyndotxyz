<script lang="ts">
  import { getContext, onMount, tick } from "svelte";
  import { copy, type SiteLocaleContext } from "#lib/i18n";
  import PanelControls from "./PanelControls.svelte";
  import { getPhotoSwipeDirection } from "./photo-viewer";
  import {
    buildPhotoGalleryItems,
    filterPhotoGalleryItems,
    type GalleryAlbum,
    type GalleryPhoto,
  } from "./photo-gallery";

  type PanelSize = "normal" | "minimized" | "maximized";

  let { albumSlug = "" }: { albumSlug?: string } = $props();
  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
  let photos = $state<GalleryPhoto[]>([]);
  let albums = $state<GalleryAlbum[]>([]);
  let photoQuery = $state("");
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
      : photos
  );
  let galleryItems = $derived(
    albumSlug
      ? visiblePhotos.map((photo) => ({ type: "photo" as const, photo }))
      : buildPhotoGalleryItems(photos, albums)
  );
  let filteredGalleryItems = $derived(
    filterPhotoGalleryItems(galleryItems, photos, photoQuery)
  );

  function formatPhotoDate(timestamp: number): string {
    return new Date(timestamp).toLocaleDateString(
      locale.state.language === "id" ? "id-ID" : "en-US",
      { year: "numeric", month: "long", day: "numeric" }
    );
  }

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
    const direction = getPhotoSwipeDirection(touch.clientX - touchStart.x, touch.clientY - touchStart.y, false);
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
  <label class="photo-search-label" for="photo-search">{text.findPhoto}</label>
  <input id="photo-search" class="photo-search" type="search" bind:value={photoQuery} placeholder={text.photoSearchPlaceholder} />
</section>

{#if albumSlug && album}
  <a class="back-link" href="/photos">{text.allAlbums}</a>
{/if}

{#if loading}
  <p class="muted">{text.loadingPhotos}</p>
{:else if loadError}
  <p role="status" class="muted">{loadError}</p>
{:else}
  {#if filteredGalleryItems.length}
    <div class="photo-grid">
      {#each filteredGalleryItems as item (item.type === "album" ? `album:${item.album.slug}` : `photo:${item.photo.id}`)}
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
              {#if item.photoCount > item.previewPhotos.length}
                <span class="album-overflow">+{item.photoCount - item.previewPhotos.length}</span>
              {/if}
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
    <p class="muted">{photoQuery ? text.noPhotoMatches : text.noPhotos}</p>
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
    ontouchcancel={() => { touchStart = null; }}
    onkeydown={(event) => {
      if (event.key === "Escape") closePhoto();
      if (event.key === "ArrowRight") navigatePhoto("left");
      if (event.key === "ArrowLeft") navigatePhoto("right");
    }}
  >
    <div class="viewer-toolbar">
      <div>
        {#if visiblePhotos.length > 1}
          <button class="quiet-button" aria-label={text.previousPhoto} onclick={() => navigatePhoto("right")}>←</button>
          <button class="quiet-button" aria-label={text.nextPhoto} onclick={() => navigatePhoto("left")}>→</button>
        {/if}
        <PanelControls size={viewerSize} onChange={setViewerSize} />
        <button class="quiet-button" aria-label={text.closeViewer} onclick={closePhoto}>×</button>
      </div>
    </div>
    <div class="viewer-content">
      <img class="viewer-image" src={selected.url} alt={selected.description || selected.title || text.photosTitle} />
      <div class="viewer-details">
        <div>
          <h2>{selected.title || selected.description || text.photosTitle}</h2>
          {#if selected.location || selected.album || selected.takenAt || selected.createdAt}
            <p class="viewer-meta">
              {#if selected.location}{selected.location}{/if}
              {#if selected.location && (selected.takenAt || selected.createdAt)} · {/if}
              {#if selected.takenAt || selected.createdAt}{formatPhotoDate(selected.takenAt || selected.createdAt || 0)}{/if}
              {#if selected.album}<span> · {selected.album}</span>{/if}
            </p>
          {/if}
        </div>
        {#if selected.description && selected.description !== selected.title}<p>{selected.description}</p>{/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .page-intro { padding-bottom: 25px; }
  .photo-search-label { display: block; margin: 20px 0 6px; color: var(--muted); font-size: 12px; }
  .photo-search { width: 100%; padding: 11px 0; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: var(--ink); }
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
  .album-overflow { position: absolute; right: 9px; bottom: 9px; display: grid; min-width: 28px; height: 28px; place-items: center; padding: 0 6px; border: 1px solid #ffffff44; border-radius: 999px; background: #080808bb; color: #fff; font-size: 11px; }
  .album-tile:hover .album-preview img { opacity: .82; }
  .album-caption { position: absolute; inset: auto 0 0; display: flex; align-items: end; justify-content: space-between; gap: 12px; padding: 28px 12px 10px; color: #fff; background: linear-gradient(transparent, #000c); }
  .album-caption > span:first-child { display: grid; gap: 3px; min-width: 0; }
  .album-caption strong { overflow: hidden; font-size: 13px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .album-caption small { color: #e3e3e3; font-size: 11px; }
  .album-caption > span:last-child { flex: 0 0 auto; color: #e3e3e3; }
  .photo-viewer { position: fixed; z-index: 60; inset: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 10px; padding: max(14px, env(safe-area-inset-top)) 18px max(14px, env(safe-area-inset-bottom)); background: #080808f5; touch-action: pan-y pinch-zoom; }
  .viewer-expanded { padding: 22px clamp(22px, 8vw, 120px); }
  .viewer-minimized { inset: auto 12px 12px auto; display: block; width: min(420px, calc(100vw - 24px)); padding: 0 12px; border: 1px solid var(--line); background: #090909; }
  .viewer-minimized .viewer-image { display: none; }
  .viewer-toolbar { display: flex; justify-content: flex-end; align-items: center; gap: 20px; }
  .viewer-toolbar > div { display: flex; gap: 8px; }
  .viewer-content { display: grid; min-height: 0; grid-template-rows: minmax(0, 1fr) auto; gap: 14px; overflow-y: auto; }
  .viewer-image { display: block; width: 100%; height: 100%; min-height: 0; object-fit: contain; }
  .viewer-details { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 8px 20px; width: min(100%, 760px); margin: 0 auto; padding: 0 0 12px; }
  .viewer-details h2 { margin: 0; font-size: clamp(17px, 2.4vw, 22px); font-weight: 550; letter-spacing: -.025em; }
  .viewer-meta, .viewer-details > p { margin: 5px 0 0; color: var(--muted); font-size: 13px; line-height: 1.55; }
  .viewer-details > p { grid-column: 1 / -1; margin-top: 0; }
  .viewer-minimized .viewer-content { display: none; }
  @media (max-width: 560px) {
    .viewer-details { grid-template-columns: 1fr; }
    .viewer-details > p { grid-column: auto; }
  }
</style>
