<script lang="ts">
  import { onMount, tick } from "svelte";
  import PanelControls from "./PanelControls.svelte";
  import { getPhotoSwipeDirection } from "./photo-viewer";

  interface Photo {
    id: string;
    url: string;
    description: string;
    aspectRatio: number;
    album?: string;
    tags?: string[];
    music?: { videoId?: string; title: string; artist: string; artworkUrl?: string; sourceUrl?: string; startMs?: number } | null;
  }
  interface Album { slug: string; name: string; coverPhotoId?: string }
  type PanelSize = "normal" | "minimized" | "maximized";

  let { albumSlug = "" }: { albumSlug?: string } = $props();
  let photos = $state<Photo[]>([]);
  let albums = $state<Album[]>([]);
  let selected = $state<Photo | null>(null);
  let loadError = $state("");
  let loading = $state(true);
  let viewerSize = $state<PanelSize>("normal");
  let viewerElement = $state<HTMLDivElement>();
  let lastFocusedElement: HTMLElement | null = null;
  let openedFromGallery = false;
  let touchStart: { x: number; y: number } | null = null;
  let album = $derived(albums.find((item) => item.slug === albumSlug));
  let visiblePhotos = $derived(albumSlug ? photos.filter((photo) => photo.album === album?.name) : photos);
  let uniqueAlbums = $derived(albums.filter((item) => photos.some((photo) => photo.album === item.name)));
  let albumRows = $derived(uniqueAlbums.map((item) => ({
    ...item,
    cover: photos.find((photo) => photo.id === item.coverPhotoId) || photos.find((photo) => photo.album === item.name),
  })));

  function syncHash() {
    const previous = selected;
    let id = "";
    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      if (previous) dispatchPhotoMusic(previous, false);
      selected = null;
      openedFromGallery = false;
      return;
    }
    selected = visiblePhotos.find((photo) => photo.id === id) || null;
    if (previous?.id !== selected?.id) {
      if (previous) dispatchPhotoMusic(previous, false);
      if (selected) dispatchPhotoMusic(selected, true, false);
    }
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

  function openPhoto(photo: Photo) {
    lastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openedFromGallery = true;
    selected = photo;
    window.history.pushState(null, "", `${window.location.pathname}${window.location.search}#${encodeURIComponent(photo.id)}`);
    dispatchPhotoMusic(photo, true, true);
    void tick().then(() => viewerElement?.focus());
  }

  function closePhoto() {
    if (selected) {
      dispatchPhotoMusic(selected, false);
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
    const previous = selected;
    const next = visiblePhotos[(index + offset + visiblePhotos.length) % visiblePhotos.length];
    if (!next) return;
    selected = next;
    if (previous) dispatchPhotoMusic(previous, false);
    if (selected) dispatchPhotoMusic(selected, true, true);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${encodeURIComponent(selected.id)}`);
  }

  function dispatchPhotoMusic(photo: Photo, active: boolean, userGesture = false) {
    window.dispatchEvent(new CustomEvent("site:photo-track", {
      detail: { photoId: photo.id, music: photo.music, active, userGesture },
    }));
  }

  function openPhotoLyrics() {
    window.dispatchEvent(new Event("site:open-photo-lyrics"));
    closePhoto();
    window.setTimeout(() => {
      document.getElementById("now-playing")?.scrollIntoView({ behavior: "smooth", block: "end" });
    });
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
          loadError = "This album could not be found.";
        }
        syncHash();
      } catch (error) {
        console.error("Could not load photo archive:", error);
        if (active) loadError = "The photo archive is temporarily unavailable.";
      } finally {
        if (active) loading = false;
      }
    };
    void load();
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("popstate", syncHash);
    return () => {
      active = false;
      if (selected) dispatchPhotoMusic(selected, false);
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("popstate", syncHash);
    };
  });
</script>

<section class="page-intro">
  <p class="eyebrow">{album ? "Album" : "Archive"}</p>
  <h1>{album?.name || "Photos"}</h1>
  <p class="intro-copy">{album ? "Photographs from this collection." : "A few places and moments worth keeping."}</p>
</section>

{#if albumSlug && album}
  <a class="back-link" href="/photos">← All albums</a>
{/if}

{#if loading}
  <p class="muted">Loading photographs…</p>
{:else if loadError}
  <p role="status" class="muted">{loadError}</p>
{:else}
  {#if !albumSlug && uniqueAlbums.length}
    <section class="album-list" aria-label="Photo albums">
      {#each albumRows as item}
        <a class="album-row" href="/photos/{encodeURIComponent(item.slug)}">
          {#if item.cover}<img src={item.cover.url} alt="" loading="lazy" />{/if}
          <span>{item.name}</span>
          <span class="muted">{photos.filter((photo) => photo.album === item.name).length} photographs</span>
          <b>↗</b>
        </a>
      {/each}
    </section>
  {/if}

  {#if visiblePhotos.length}
    <div class="photo-grid">
      {#each visiblePhotos as photo (photo.id)}
        <a
          id={photo.id}
          class="photo-tile"
          href="#{encodeURIComponent(photo.id)}"
          onclick={(event) => { event.preventDefault(); openPhoto(photo); }}
          aria-label={`View ${photo.description || "photograph"}`}
        >
          <img src={photo.url} alt={photo.description || "Photograph"} loading="lazy" style={`aspect-ratio:${Math.max(0.5, Math.min(2.5, photo.aspectRatio || 1))}`} />
          {#if photo.music}<span class="music-mark" aria-label="Music attached">♫</span>{/if}
        </a>
      {/each}
    </div>
  {:else}
    <p class="muted">No photographs in this collection yet.</p>
  {/if}
{/if}

{#if selected}
  <div
    class={`photo-viewer${viewerSize === "maximized" ? " viewer-expanded" : ""}${viewerSize === "minimized" ? " viewer-minimized" : ""}`}
    role="dialog"
    aria-modal="true"
    aria-label="Photograph viewer"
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
      <p>{selected.description || "Photograph"}{#if selected.album}<span class="muted"> · {selected.album}</span>{/if}</p>
      <div>
        {#if visiblePhotos.length > 1}
          <button class="quiet-button" aria-label="Previous photograph" onclick={() => navigatePhoto("right")}>←</button>
          <button class="quiet-button" aria-label="Next photograph" onclick={() => navigatePhoto("left")}>→</button>
        {/if}
        <PanelControls size={viewerSize} onChange={setViewerSize} />
        <button class="quiet-button" aria-label="Close viewer" onclick={closePhoto}>×</button>
      </div>
    </div>
    <img class="viewer-image" src={selected.url} alt={selected.description || "Photograph"} />
    {#if selected.music}
      <div class="photo-music">
        {#if selected.music.artworkUrl}<img src={selected.music.artworkUrl} alt="" />{/if}
        <div><p>{selected.music.title}</p><p class="muted">{selected.music.artist}</p></div>
        <button class="quiet-button" onclick={openPhotoLyrics}>Player & lyrics</button>
        {#if selected.music.sourceUrl}<a href={selected.music.sourceUrl} target="_blank" rel="noreferrer">Open track ↗</a>{/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .page-intro { padding-bottom: 25px; }
  .back-link { display: inline-block; margin-bottom: 22px; color: var(--muted); font-size: 12px; text-decoration: none; }
  .album-list { margin-bottom: 32px; }
  .album-row { display: grid; grid-template-columns: 72px 1fr 1fr 18px; align-items: center; gap: 14px; padding: 12px 0; border-top: 1px solid var(--line); text-decoration: none; }
  .album-row img { width: 72px; height: 54px; object-fit: cover; background: #171717; }
  .album-row > span:nth-child(2) { font-size: 14px; }
  .album-row .muted { font-size: 11px; }
  .album-row b { color: var(--muted); font-weight: 400; }
  .photo-grid { columns: 3 220px; column-gap: 12px; }
  .photo-tile { position: relative; display: block; break-inside: avoid; margin: 0 0 12px; overflow: hidden; background: #171717; }
  .photo-tile img { display: block; width: 100%; height: auto; object-fit: cover; transition: opacity .2s ease; }
  .photo-tile:hover img { opacity: .8; }
  .music-mark { position: absolute; right: 9px; bottom: 9px; display: grid; width: 27px; height: 27px; place-items: center; border: 1px solid #ffffff66; border-radius: 50%; background: #090909aa; font-size: 14px; }
  .photo-viewer { position: fixed; z-index: 60; inset: 0; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 14px; padding: max(14px, env(safe-area-inset-top)) 18px max(14px, env(safe-area-inset-bottom)); background: #080808f5; }
  .viewer-expanded { padding: 22px clamp(22px, 8vw, 120px); }
  .viewer-minimized { inset: auto 12px 12px auto; display: block; width: min(420px, calc(100vw - 24px)); padding: 0 12px; border: 1px solid var(--line); background: #090909; }
  .viewer-minimized .viewer-image, .viewer-minimized .photo-music { display: none; }
  .viewer-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 20px; }
  .viewer-toolbar p { margin: 0; font-size: 13px; }
  .viewer-toolbar > div { display: flex; gap: 8px; }
  .viewer-image { width: 100%; height: 100%; min-height: 0; object-fit: contain; }
  .photo-music { display: flex; align-items: center; gap: 10px; padding-top: 10px; border-top: 1px solid var(--line); }
  .photo-music img { width: 38px; height: 38px; object-fit: cover; }
  .photo-music p { margin: 0 0 3px; font-size: 12px; }
  .photo-music .muted { font-size: 11px; }
  .photo-music a { margin-left: auto; font-size: 11px; }
  @media (max-width: 560px) {
    .album-row { grid-template-columns: 58px 1fr 18px; gap: 10px; }
    .album-row img { width: 58px; height: 48px; }
    .album-row .muted { grid-column: 2; grid-row: 2; }
    .album-row b { grid-column: 3; grid-row: 1 / span 2; }
  }
</style>
