<script lang="ts">
  import { getContext, onMount, tick } from "svelte";
  import { copy, type SiteLocaleContext } from "#lib/i18n";
  import PanelControls from "./PanelControls.svelte";
  import { clampPhotoZoom, getPhotoPanBounds, getPhotoSwipeDirection, MAX_PHOTO_ZOOM } from "./photo-viewer";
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
  let fullscreenError = $state("");
  let zoomScale = $state(1);
  let zoomPan = $state({ x: 0, y: 0 });
  let isPanning = $state(false);
  let viewerElement = $state<HTMLDivElement>();
  let viewerStage = $state<HTMLDivElement>();
  let viewerImage = $state<HTMLImageElement>();
  let lastFocusedElement: HTMLElement | null = null;
  let openedFromGallery = false;
  let touchStart: { x: number; y: number } | null = null;
  let touchPanStart: { x: number; y: number; panX: number; panY: number } | null = null;
  let pinchStart: { distance: number; centerX: number; centerY: number; scale: number; panX: number; panY: number } | null = null;
  let pointerPanStart: { id: number; x: number; y: number; panX: number; panY: number } | null = null;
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

  async function setViewerSize(size: PanelSize) {
    fullscreenError = "";
    if (size === "maximized") {
      if (!viewerElement?.requestFullscreen) {
        fullscreenError = text.fullscreenUnavailable;
        return;
      }
      try {
        await viewerElement.requestFullscreen();
      } catch (error) {
        console.error("Could not enter photo full-screen mode:", error);
        fullscreenError = text.fullscreenUnavailable;
      }
      return;
    }

    if (document.fullscreenElement === viewerElement) {
      try {
        await document.exitFullscreen();
      } catch (error) {
        console.error("Could not exit photo full-screen mode:", error);
        fullscreenError = text.fullscreenUnavailable;
      }
    } else {
      viewerSize = "normal";
    }
  }

  function syncFullscreenSize() {
    viewerSize = document.fullscreenElement === viewerElement ? "maximized" : "normal";
  }

  function constrainPan(x: number, y: number, scale = zoomScale) {
    if (!viewerImage || !viewerStage) return { x: 0, y: 0 };
    const stageStyle = getComputedStyle(viewerStage);
    const stageWidth = viewerStage.clientWidth - parseFloat(stageStyle.paddingLeft) - parseFloat(stageStyle.paddingRight);
    const stageHeight = viewerStage.clientHeight - parseFloat(stageStyle.paddingTop) - parseFloat(stageStyle.paddingBottom);
    const { x: maxX, y: maxY } = getPhotoPanBounds(
      viewerImage.naturalWidth,
      viewerImage.naturalHeight,
      viewerImage.clientWidth,
      viewerImage.clientHeight,
      stageWidth,
      stageHeight,
      scale,
    );
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }

  function setZoom(scale: number) {
    zoomScale = clampPhotoZoom(scale);
    zoomPan = zoomScale === 1 ? { x: 0, y: 0 } : constrainPan(zoomPan.x, zoomPan.y);
  }

  function resetZoom() {
    zoomScale = 1;
    zoomPan = { x: 0, y: 0 };
    isPanning = false;
  }

  function onViewerTouchStart(event: TouchEvent) {
    if (event.touches.length >= 2) {
      const first = event.touches[0];
      const second = event.touches[1];
      if (!first || !second) return;
      touchStart = null;
      touchPanStart = null;
      pinchStart = {
        distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY),
        centerX: (first.clientX + second.clientX) / 2,
        centerY: (first.clientY + second.clientY) / 2,
        scale: zoomScale,
        panX: zoomPan.x,
        panY: zoomPan.y,
      };
      return;
    }

    const touch = event.touches[0];
    if (!touch) return;
    pinchStart = null;
    if (zoomScale > 1) {
      touchStart = null;
      touchPanStart = { x: touch.clientX, y: touch.clientY, panX: zoomPan.x, panY: zoomPan.y };
      isPanning = true;
    } else {
      touchPanStart = null;
      touchStart = { x: touch.clientX, y: touch.clientY };
    }
  }

  function onViewerTouchMove(event: TouchEvent) {
    if (event.touches.length >= 2 && pinchStart) {
      const first = event.touches[0];
      const second = event.touches[1];
      if (!first || !second) return;
      const distance = Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
      const centerX = (first.clientX + second.clientX) / 2;
      const centerY = (first.clientY + second.clientY) / 2;
      setZoom(pinchStart.scale * distance / pinchStart.distance);
      zoomPan = constrainPan(
        pinchStart.panX + centerX - pinchStart.centerX,
        pinchStart.panY + centerY - pinchStart.centerY,
      );
      return;
    }

    const touch = event.touches[0];
    if (touch && touchPanStart && zoomScale > 1) {
      zoomPan = constrainPan(
        touchPanStart.panX + touch.clientX - touchPanStart.x,
        touchPanStart.panY + touch.clientY - touchPanStart.y,
      );
    }
  }

  function onViewerPointerDown(event: PointerEvent) {
    if (event.pointerType === "touch" || event.button !== 0 || zoomScale <= 1 || event.target !== viewerImage) return;
    pointerPanStart = { id: event.pointerId, x: event.clientX, y: event.clientY, panX: zoomPan.x, panY: zoomPan.y };
    viewerStage?.setPointerCapture(event.pointerId);
    isPanning = true;
  }

  function onViewerPointerMove(event: PointerEvent) {
    if (!pointerPanStart || pointerPanStart.id !== event.pointerId) return;
    zoomPan = constrainPan(
      pointerPanStart.panX + event.clientX - pointerPanStart.x,
      pointerPanStart.panY + event.clientY - pointerPanStart.y,
    );
  }

  function onViewerPointerEnd(event: PointerEvent) {
    if (!pointerPanStart || pointerPanStart.id !== event.pointerId) return;
    pointerPanStart = null;
    isPanning = false;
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
    resetZoom();
    fullscreenError = "";
    window.history.pushState(null, "", `${window.location.pathname}${window.location.search}#${encodeURIComponent(photo.id)}`);
    void tick().then(() => viewerElement?.focus());
  }

  function closePhoto() {
    if (document.fullscreenElement === viewerElement) {
      void document.exitFullscreen().catch((error: unknown) => {
        console.error("Could not exit photo full-screen mode:", error);
      });
    }
    resetZoom();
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
    resetZoom();
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${encodeURIComponent(selected.id)}`);
  }

  function onTouchEnd(event: TouchEvent) {
    if (event.touches.length) {
      pinchStart = null;
      const remaining = event.touches[0];
      if (remaining && zoomScale > 1) {
        touchPanStart = { x: remaining.clientX, y: remaining.clientY, panX: zoomPan.x, panY: zoomPan.y };
      }
      return;
    }
    pinchStart = null;
    touchPanStart = null;
    isPanning = false;
    if (zoomScale > 1) {
      touchStart = null;
      return;
    }
    if (!selected || !touchStart) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const direction = getPhotoSwipeDirection(touch.clientX - touchStart.x, touch.clientY - touchStart.y, zoomScale > 1);
    touchStart = null;
    if (direction) navigatePhoto(direction);
  }

  function onFullscreenKey(event: KeyboardEvent) {
    if (event.key === "Escape" && document.fullscreenElement === viewerElement) return;
    if (event.key === "Escape") closePhoto();
    if (event.key === "ArrowRight") navigatePhoto("left");
    if (event.key === "ArrowLeft") navigatePhoto("right");
    if (event.key === "+" || event.key === "=") setZoom(zoomScale + 0.5);
    if (event.key === "-" || event.key === "_") setZoom(zoomScale - 0.5);
    if (event.key === "0") resetZoom();
  }

  onMount(() => {
    let active = true;
    document.addEventListener("fullscreenchange", syncFullscreenSize);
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
      document.removeEventListener("fullscreenchange", syncFullscreenSize);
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
    onclick={(event) => {
      if (event.target instanceof Element && event.target.closest(".viewer-image, .viewer-actions")) return;
      closePhoto();
    }}
    onkeydown={onFullscreenKey}
  >
    <div class="viewer-toolbar">
      <div class="viewer-context">
        <span class="viewer-count" aria-live="polite">
          {visiblePhotos.findIndex((photo) => photo.id === selected?.id) + 1} / {visiblePhotos.length}
        </span>
        {#if fullscreenError}<small role="status">{fullscreenError}</small>{/if}
      </div>
      <div class="viewer-actions">
        {#if visiblePhotos.length > 1}
          <button class="viewer-action" aria-label={text.previousPhoto} onclick={() => navigatePhoto("right")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7" /></svg>
          </button>
          <button class="viewer-action" aria-label={text.nextPhoto} onclick={() => navigatePhoto("left")}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 5 7 7-7 7" /></svg>
          </button>
        {/if}
        <button class="viewer-action" aria-label={text.zoomOutPhoto} disabled={zoomScale <= 1} onclick={() => setZoom(zoomScale - 0.5)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5M7.5 10.5h6" /></svg>
        </button>
        <button class="viewer-action" aria-label={text.zoomInPhoto} disabled={zoomScale >= MAX_PHOTO_ZOOM} onclick={() => setZoom(zoomScale + 0.5)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5M7.5 10.5h6M10.5 7.5v6" /></svg>
        </button>
        <PanelControls
          size={viewerSize}
          expandLabel={text.enterFullscreen}
          restoreLabel={text.exitFullscreen}
          onChange={setViewerSize}
        />
        <button class="viewer-action" aria-label={text.closeViewer} onclick={closePhoto}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </div>
    </div>
    <div class="viewer-content">
      <div
        class="viewer-stage"
        role="group"
        aria-label={text.viewPhoto}
        bind:this={viewerStage}
        ontouchstart={onViewerTouchStart}
        ontouchmove={onViewerTouchMove}
        ontouchend={onTouchEnd}
        ontouchcancel={() => {
          touchStart = null;
          touchPanStart = null;
          pinchStart = null;
          isPanning = false;
        }}
        onpointerdown={onViewerPointerDown}
        onpointermove={onViewerPointerMove}
        onpointerup={onViewerPointerEnd}
        onpointercancel={onViewerPointerEnd}
        ondblclick={() => setZoom(zoomScale === 1 ? 2 : 1)}
      >
        <img
          class={`viewer-image${zoomScale > 1 ? " zoomed" : ""}${isPanning ? " panning" : ""}`}
          bind:this={viewerImage}
          src={selected.url}
          alt={selected.description || selected.title || text.photosTitle}
          draggable="false"
          style={`transform:translate3d(${zoomPan.x}px,${zoomPan.y}px,0) scale(${zoomScale})`}
        />
      </div>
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
  .photo-viewer { position: fixed; z-index: 60; inset: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 10px; padding: max(14px, env(safe-area-inset-top)) 18px max(14px, env(safe-area-inset-bottom)); background: #080808e8; }
  .photo-viewer:fullscreen { width: 100%; height: 100%; background: #080808; }
  .viewer-expanded { padding: 22px clamp(22px, 8vw, 120px); }
  .viewer-minimized { inset: auto 12px 12px auto; display: block; width: min(420px, calc(100vw - 24px)); padding: 0 12px; border: 1px solid var(--line); background: #090909; }
  .viewer-minimized .viewer-image { display: none; }
  .viewer-toolbar { position: relative; z-index: 2; display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 48px; }
  .viewer-context { display: grid; gap: 4px; min-width: 0; }
  .viewer-count { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
  .viewer-context small { max-width: 200px; color: var(--accent); font-size: 11px; }
  .viewer-actions { display: flex; align-items: center; gap: 4px; padding: 4px; border: 1px solid #ffffff1c; border-radius: 999px; background: #101115c9; box-shadow: 0 8px 26px #0006; backdrop-filter: blur(12px); }
  .viewer-action { display: grid; width: 44px; height: 44px; box-sizing: border-box; flex: 0 0 44px; place-items: center; padding: 0; border: 1px solid transparent; border-radius: 50%; background: transparent; color: var(--muted); cursor: pointer; transition: background .16s ease, border-color .16s ease, color .16s ease; }
  .viewer-action:hover { border-color: #ffffff24; background: #ffffff12; color: var(--ink); }
  .viewer-action:disabled { cursor: default; opacity: .4; }
  .viewer-action:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .viewer-action svg { display: block; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; }
  .viewer-actions :global(.panel-controls) { gap: 4px; }
  .viewer-actions :global(.panel-controls button) { width: 44px; height: 44px; border-color: transparent; color: var(--muted); }
  .viewer-actions :global(.panel-controls button:hover) { border-color: #ffffff24; background: #ffffff12; color: var(--ink); }
  .viewer-actions :global(.panel-controls svg) { width: 18px; height: 18px; }
  .viewer-content { display: grid; min-height: 0; grid-template-rows: minmax(0, 1fr) auto; gap: 14px; overflow-y: auto; }
  .viewer-stage { display: grid; min-width: 0; min-height: 0; box-sizing: border-box; overflow: hidden; padding: clamp(16px, 4vw, 56px); place-items: center; touch-action: none; }
  .viewer-image { display: block; width: min(100%, 78vw); height: min(100%, 58vh); object-fit: contain; transform-origin: center; user-select: none; -webkit-user-drag: none; transition: transform .16s ease; }
  .viewer-image.zoomed { cursor: grab; }
  .viewer-image.panning { cursor: grabbing; transition: none; }
  .viewer-details { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 8px 20px; width: min(100%, 760px); margin: 0 auto; padding: 12px 0 12px; border-top: 1px solid #ffffff16; }
  .viewer-details h2 { margin: 0; font-size: clamp(17px, 2.4vw, 22px); font-weight: 550; letter-spacing: -.025em; }
  .viewer-meta, .viewer-details > p { margin: 5px 0 0; color: var(--muted); font-size: 13px; line-height: 1.55; }
  .viewer-details > p { grid-column: 1 / -1; margin-top: 0; }
  .viewer-minimized .viewer-content { display: none; }
  @media (max-width: 560px) {
    .viewer-image { width: min(100%, 92vw); height: min(100%, 62svh); }
    .viewer-details { grid-template-columns: 1fr; }
    .viewer-details > p { grid-column: auto; }
    .viewer-toolbar { gap: 8px; }
    .viewer-actions { gap: 0; padding: 2px; }
    .viewer-actions :global(.panel-controls) { gap: 0; }
    .viewer-action, .viewer-actions :global(.panel-controls button) { width: 40px; height: 40px; flex-basis: 40px; }
  }
</style>
