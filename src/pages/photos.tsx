import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import Head from "next/head";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Grid,
  Layers,
  X,
  ChevronLeft,
  ChevronRight,
  Calendar,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { PageFooter } from "../components/PageFooter";
import { getPhotoAlbums, getPhotos, PhotoAlbum } from "../lib/photos";
import type { GetServerSideProps } from "next";

interface Photo {
  id: string;
  url: string;
  description: string;
  aspectRatio: number;
  tags?: string[];
  album?: string;
  music?: {
    title: string;
    artist: string;
    artworkUrl?: string;
    sourceUrl?: string;
    startMs?: number;
  } | null;
  createdAt: number;
  blurDataUrl?: string;
}

const loadedImages = new Set<string>();

export interface PhotosPageProps {
  photos?: Photo[];
  albums?: PhotoAlbum[];
  album?: PhotoAlbum | null;
}

export function getPhotoSwipeDirection(
  deltaX: number,
  deltaY: number,
  isZoomed: boolean
): "left" | "right" | null {
  if (
    isZoomed ||
    Math.abs(deltaX) < 48 ||
    Math.abs(deltaX) < Math.abs(deltaY) * 1.25
  ) {
    return null;
  }

  return deltaX < 0 ? "left" : "right";
}

function GalleryImage({
  photo,
  isMasonry,
}: {
  photo: Photo;
  isMasonry: boolean;
}) {
  return (
    <div
      className="relative w-full overflow-hidden bg-neutral-200 dark:bg-neutral-800"
      style={isMasonry ? { aspectRatio: photo.aspectRatio } : { height: "100%" }}
    >
      {/* Tiny Base64 Blur Placeholder (rendered underneath) */}
      {photo.blurDataUrl && (
        <img
          src={photo.blurDataUrl}
          alt=""
          width={1200}
          height={900}
          className="absolute inset-0 h-full w-full object-cover pointer-events-none filter blur-md scale-110"
        />
      )}

      {/* Full-resolution Image (always visible, covers placeholder when loaded) */}
      <img
        src={photo.url}
        alt={photo.description || "Gallery Photo"}
        width={1200}
        height={900}
        loading="lazy"
        className={`relative z-10 w-full group-hover:scale-103 transition-transform duration-500 ${
          isMasonry ? "h-auto" : "h-full object-cover"
        }`}
        style={isMasonry ? { aspectRatio: photo.aspectRatio } : undefined}
      />
    </div>
  );
}




export default function PhotosPage({
  photos: initialPhotos,
  albums = [],
  album = null,
}: PhotosPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos || []);
  const [loading, setLoading] = useState(!initialPhotos);
  const [loadError, setLoadError] = useState(false);

  // Layout toggles
  const [isMasonry, setIsMasonry] = useState(true);

  // Filtering and searching states
  const [selectedTag, setSelectedTag] = useState("All");

  // Progressive loading states
  const [visibleCount, setVisibleCount] = useState(12);
  const [hasMore, setHasMore] = useState(true);

  // Zoom Viewer states
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [viewerControlsVisible, setViewerControlsVisible] = useState(true);
  const viewerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const viewerControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zoomRef = useRef(1);
  const rotationRef = useRef(0);
  const panRef = useRef({ x: 0, y: 0 });
  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);
  const tapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  // Load layout setting on mount
  useEffect(() => {
    const savedLayout = localStorage.getItem("photo-layout");
    if (savedLayout === "square") {
      setIsMasonry(false);
    }

    // Fetch photos from API if static props are empty
    if (!initialPhotos || initialPhotos.length === 0) {
      fetch("/api/photos")
        .then((res) => {
          if (!res.ok) throw new Error(`Photo request failed: ${res.status}`);
          return res.json();
        })
        .then((data) => {
          if (!data.success) throw new Error("Photo response was unsuccessful");
          setPhotos(data.photos || []);
          setLoading(false);
          setLoadError(false);
        })
        .catch((err) => {
          console.error("Failed to load photos:", err);
          setLoadError(true);
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, [initialPhotos]);

  const handleToggleLayout = () => {
    const nextLayout = isMasonry ? "square" : "masonry";
    setIsMasonry(!isMasonry);
    localStorage.setItem("photo-layout", nextLayout);
  };

  // Get unique tags list across all photos
  const tagsList = ["All", ...Array.from(new Set(photos.flatMap((p) => p.tags || [])))];

  // Filter photos
  const filteredPhotos = useMemo(
    () =>
      photos.filter((photo) => {
        if (selectedTag === "All") return true;
        return photo.tags?.includes(selectedTag);
      }),
    [photos, selectedTag]
  );

  useEffect(() => {
    if (!filteredPhotos.length) return;
    const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    if (!id) return;
    const index = filteredPhotos.findIndex((photo) => photo.id === id);
    if (index >= 0) {
      setVisibleCount((count) => Math.max(count, index + 1));
      setZoomIndex(index);
      requestAnimationFrame(() => {
        document.getElementById(`photo-${id}`)?.scrollIntoView({
          block: "center",
          behavior: "smooth",
        });
      });
    }
  }, [filteredPhotos]);

  useEffect(() => {
    const syncViewerFromHistory = () => {
      const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      const index = filteredPhotos.findIndex((photo) => photo.id === id);
      setZoomIndex(index < 0 ? null : index);
    };
    window.addEventListener("popstate", syncViewerFromHistory);
    return () => window.removeEventListener("popstate", syncViewerFromHistory);
  }, [filteredPhotos]);

  useEffect(() => {
    if (zoomIndex === null) return;
    const photo = filteredPhotos[zoomIndex];
    if (!photo) return;
    const nextHash = `#${encodeURIComponent(photo.id)}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(
        null,
        "",
        `${window.location.pathname}${window.location.search}${nextHash}`
      );
    }
  }, [zoomIndex, filteredPhotos]);

  // Handle infinite scroll / progressive loading
  useEffect(() => {
    setHasMore(visibleCount < filteredPhotos.length);
  }, [visibleCount, filteredPhotos.length]);

  useEffect(() => {
    const handleScroll = () => {
      if (loading) return;
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const windowHeight = window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;

      // If within 300px from bottom, load more
      if (docHeight - (scrollTop + windowHeight) < 300 && hasMore) {
        setVisibleCount((prev) => Math.min(prev + 12, filteredPhotos.length));
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [loading, hasMore, filteredPhotos.length]);

  const displayedPhotos = filteredPhotos.slice(0, visibleCount);

  const isViewerOpen = zoomIndex !== null;

  const closePhotoViewer = () => {
    setZoomIndex(null);
    if (window.location.hash) {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}`
      );
    }
  };

  const showViewerControls = () => {
    setViewerControlsVisible(true);
    if (viewerControlsTimerRef.current) {
      clearTimeout(viewerControlsTimerRef.current);
    }
    viewerControlsTimerRef.current = setTimeout(() => {
      setViewerControlsVisible(false);
      viewerControlsTimerRef.current = null;
    }, 2500);
  };

  useEffect(() => {
    if (!isViewerOpen) {
      lastTriggerRef.current?.focus();
      setViewerControlsVisible(true);
      if (viewerControlsTimerRef.current) {
        clearTimeout(viewerControlsTimerRef.current);
        viewerControlsTimerRef.current = null;
      }
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    setViewerControlsVisible(true);
    viewerControlsTimerRef.current = setTimeout(() => {
      setViewerControlsVisible(false);
      viewerControlsTimerRef.current = null;
    }, 2500);

    return () => {
      if (viewerControlsTimerRef.current) {
        clearTimeout(viewerControlsTimerRef.current);
        viewerControlsTimerRef.current = null;
      }
      document.body.style.overflow = previousOverflow;
    };
  }, [isViewerOpen]);

  const applyImageTransform = () => {
    if (!imageRef.current) return;
    imageRef.current.style.transform = `translate3d(${panRef.current.x}px, ${panRef.current.y}px, 0) rotate(${rotationRef.current}deg) scale(${zoomRef.current})`;
  };

  const updateZoom = (value: number) => {
    const nextZoom = Math.min(4, Math.max(1, value));
    zoomRef.current = nextZoom;
    setZoomLevel(nextZoom);
    if (nextZoom === 1) panRef.current = { x: 0, y: 0 };
    requestAnimationFrame(applyImageTransform);
  };

  const rotatePhoto = () => {
    rotationRef.current = (rotationRef.current + 90) % 360;
    setRotation(rotationRef.current);
    requestAnimationFrame(applyImageTransform);
  };

  const resetViewerTransform = () => {
    zoomRef.current = 1;
    rotationRef.current = 0;
    panRef.current = { x: 0, y: 0 };
    dragRef.current = null;
    setZoomLevel(1);
    setRotation(0);
    requestAnimationFrame(applyImageTransform);
  };

  const handlePrevZoom = () => {
    resetViewerTransform();
    setZoomIndex((prev) => {
      if (prev === null || prev === 0) return filteredPhotos.length - 1;
      return prev - 1;
    });
  };

  const handleNextZoom = () => {
    resetViewerTransform();
    setZoomIndex((prev) => {
      if (prev === null || prev === filteredPhotos.length - 1) return 0;
      return prev + 1;
    });
  };

  const handleViewerKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (zoomIndex === null) return;

    if (event.key === "Escape") {
      closePhotoViewer();
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      handlePrevZoom();
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      handleNextZoom();
      return;
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      updateZoom(zoomRef.current + 0.25);
      return;
    }
    if (event.key === "-") {
      event.preventDefault();
      updateZoom(zoomRef.current - 0.25);
      return;
    }
    if (event.key.toLowerCase() === "r") {
      rotatePhoto();
      return;
    }
    if (event.key === "0") {
      resetViewerTransform();
      return;
    }
    if (event.key === "Tab") {
      const buttons =
        viewerRef.current?.querySelectorAll<HTMLButtonElement>(
          "button:not([disabled])"
        );
      if (!buttons?.length) return;

      const firstButton = buttons[0];
      const lastButton = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === firstButton) {
        event.preventDefault();
        lastButton.focus();
      } else if (!event.shiftKey && document.activeElement === lastButton) {
        event.preventDefault();
        firstButton.focus();
      }
    }
  };

  return (
    <>
      <Head>
        <title>{album ? `${album.name} | Photos` : "Photos"} | Abyan</title>
        <meta name="description" content="Personal photo gallery showcasing photography, design works, and captured moments." />
      </Head>

      <main className="relative min-h-screen pb-16">
        <div className="mx-auto max-w-5xl px-4 pt-12 sm:px-6 lg:px-8">

          {/* Header & Controls */}
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-3">
              <h1 className="font-display text-4xl font-black tracking-tight text-[var(--text-primary)] sm:text-5xl">
                {album?.name || "Gallery"}
              </h1>
              <p className="max-w-md text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                {album
                  ? `${filteredPhotos.length} photographs from this album.`
                  : "A diary of captures, design snaps, and misc from my life."}
              </p>
              {album && (
                <Link
                  href="/photos"
                  className="inline-block text-sm text-[var(--text-secondary)] underline underline-offset-4 hover:text-[var(--text-primary)]"
                >
                  All albums
                </Link>
              )}
            </div>

            {!album && albums.length > 0 && (
              <section className="mb-12" aria-labelledby="photo-albums-heading">
                <h2
                  id="photo-albums-heading"
                  className="mb-4 text-sm text-[var(--text-secondary)]"
                >
                  Albums
                </h2>
                <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                  {albums.map((item) => {
                    const cover = photos.find((photo) => photo.id === item.coverPhotoId);
                    const albumPhotos = photos.filter((photo) => photo.album === item.name);
                    return (
                      <Link
                        key={item.slug}
                        href={`/photos/${encodeURIComponent(item.slug)}`}
                        className="group min-w-0"
                      >
                        <div className="aspect-[4/3] overflow-hidden bg-[var(--bg-secondary)]">
                          {cover && (
                            <img
                              src={cover.url}
                              alt=""
                              width={1200}
                              height={900}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transition-none"
                              style={{ aspectRatio: cover.aspectRatio }}
                            />
                          )}
                        </div>
                        <div className="mt-2 flex items-baseline justify-between gap-3">
                          <h3 className="truncate font-medium text-[var(--text-primary)]">
                            {item.name}
                          </h3>
                          <span className="shrink-0 text-xs text-[var(--text-secondary)]">
                            {albumPhotos.length}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Layout Toggle Button */}
            <button
              type="button"
              onClick={handleToggleLayout}
              aria-label={isMasonry ? "Switch to grid layout" : "Switch to masonry layout"}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] text-[var(--text-secondary)] transition-all hover:bg-[var(--card-bg-mix)] hover:text-[var(--text-primary)] self-start sm:self-auto"
              title={isMasonry ? "Switch to Grid Layout" : "Switch to Masonry Layout"}
            >
              {isMasonry ? (
                <Grid aria-hidden="true" className="h-4.5 w-4.5" />
              ) : (
                <Layers aria-hidden="true" className="h-4.5 w-4.5" />
              )}
            </button>
          </div>

          {/* Tags Filtering Ribbon */}
          {tagsList.length > 1 && (
            <div className="scrollbar-none mb-8 flex gap-1.5 overflow-x-auto pb-2">
              {tagsList.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setSelectedTag(tag);
                      setVisibleCount(12); // Reset page count on filter change
                    }}
                    className={`min-h-11 shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                      active
                        ? "bg-[var(--accent)] text-[var(--accent-text)]"
                        : "border border-[var(--card-border)] bg-[var(--card-bg)] text-[var(--text-secondary)] hover:bg-[var(--card-bg-mix)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}

          {/* Photos Grid Container */}
          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="animate-pulse rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)]"
                  style={{ height: n % 2 === 0 ? "280px" : "200px" }}
                />
              ))}
            </div>
          ) : loadError ? (
            <p className="rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-8 text-center text-sm text-[var(--text-secondary)]" role="alert">
              Photos could not be loaded. Reload the page to try again.
            </p>
          ) : filteredPhotos.length === 0 ? (
            <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-12 text-center text-sm text-[var(--text-secondary)] italic">
              No photos found under this tag filter.
            </div>
          ) : (
            <div
              className={
                isMasonry
                  ? "columns-1 gap-4 sm:columns-2 md:columns-3 lg:columns-3"
                  : "grid gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-3"
              }
            >
              {displayedPhotos.map((photo, index) => {
                // Find photo index in filtered list for zooming reference
                const filteredIndex = filteredPhotos.findIndex((p) => p.id === photo.id);

                return (
                  <motion.button
                    type="button"
                    key={photo.id}
                    id={`photo-${photo.id}`}
                    layout="position"
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 15 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      default: {
                        duration: prefersReducedMotion ? 0 : 0.3,
                        delay: prefersReducedMotion ? 0 : (index % 6) * 0.05,
                      },
                      layout: { duration: prefersReducedMotion ? 0 : 0.3 },
                    }}
                    onClick={(event) => {
                      lastTriggerRef.current = event.currentTarget;
                      resetViewerTransform();
                      setZoomIndex(filteredIndex);
                    }}
                    className={`group relative mb-4 inline-block cursor-zoom-in overflow-hidden rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-0 text-left transition-colors ${
                      isMasonry ? "inline-block w-full break-inside-avoid" : "aspect-square"
                    }`}
                    aria-label={`View photo: ${photo.description || "Photo"}${
                      photo.music ? `, with ${photo.music.title} by ${photo.music.artist}` : ""
                    }`}
                  >
                    <div className="relative w-full h-full overflow-hidden">
                      <GalleryImage photo={photo} isMasonry={isMasonry} />

                      {/* Hover Overlay */}
                      <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/10 to-transparent p-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus:opacity-100 z-20 pointer-events-none">
                        {photo.description && (
                          <p className="text-xs text-white leading-relaxed line-clamp-3 font-medium">
                            {photo.description}
                          </p>
                        )}
                        {photo.music && (
                          <p className="mt-1 truncate text-[10px] text-white/85">
                            Music: {photo.music.title}
                          </p>
                        )}
                        {photo.tags && photo.tags.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {photo.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-white/20 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase tracking-wider"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}

          {/* Loading More Indicator */}
          {hasMore && !loading && (
            <div className="mt-8 text-center text-xs text-[var(--text-secondary)] animate-pulse">
              Scroll down to load more...
            </div>
          )}
        </div>

        <div className="mx-auto max-w-5xl px-4 mt-12 sm:px-6 lg:px-8">
          <PageFooter />
        </div>
      </main>

      {/* Lightbox / Zoom View Overlay */}
      <AnimatePresence>
        {zoomIndex !== null && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
            ref={viewerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Photo viewer"
            tabIndex={-1}
            onKeyDown={handleViewerKeyDown}
            onPointerMove={showViewerControls}
            onPointerDown={showViewerControls}
            onFocusCapture={showViewerControls}
            className="fixed inset-0 z-50 flex flex-col items-center justify-between gap-2 overflow-x-hidden overflow-y-auto bg-black/98 px-[max(0.75rem,env(safe-area-inset-left))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] text-white backdrop-blur-md select-none sm:gap-3 sm:p-4"
            onClick={(event) => {
              if (
                event.target instanceof Element &&
                event.target.closest("img, button")
              ) {
                return;
              }
              closePhotoViewer();
            }}
          >
            {/* Top Toolbar */}
            <div className="flex w-full max-w-5xl items-center justify-between gap-2 text-white/85">
              <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] sm:text-xs">
                <Calendar aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="truncate">
                  {new Date(filteredPhotos[zoomIndex].createdAt).toLocaleDateString(undefined, {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={closePhotoViewer}
                aria-label="Close photo viewer"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-white/30 bg-zinc-900/95 text-white transition-colors hover:bg-zinc-800 active:bg-zinc-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            {/* Main Lightbox Content */}
            <div className="relative my-1 flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center sm:my-2">
              {/* Previous Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrevZoom();
                }}
                className={`absolute left-0 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-zinc-900/95 text-white transition-all duration-200 motion-reduce:transition-none hover:bg-zinc-800 active:bg-zinc-700 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:left-2 ${
                  viewerControlsVisible
                    ? "opacity-100"
                    : "pointer-events-none opacity-0"
                }`}
                aria-label="Previous photo"
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
              </button>

              {/* Central Zoomed Image */}
              <motion.div
                key={zoomIndex}
                initial={prefersReducedMotion ? false : { scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                className="relative z-0 isolate flex max-h-full max-w-full items-center justify-center"
                onClick={(e) => e.stopPropagation()}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={imageRef}
                  src={filteredPhotos[zoomIndex].url}
                  alt={filteredPhotos[zoomIndex].description || "Zoomed Photo"}
                  className={`max-h-[56dvh] max-w-[calc(100vw-5.5rem)] select-none object-contain transition-transform duration-200 motion-reduce:transition-none sm:max-h-[68dvh] sm:max-w-[80vw] ${
                    zoomLevel > 1 ? "cursor-grab active:cursor-grabbing" : ""
                  }`}
                  style={{
                    aspectRatio: filteredPhotos[zoomIndex].aspectRatio,
                    transform: `translate3d(${panRef.current.x}px, ${panRef.current.y}px, 0) rotate(${rotation}deg) scale(${zoomLevel})`,
                    touchAction: zoomLevel > 1 ? "none" : "pan-y",
                  }}
                  draggable={false}
                  onPointerDown={(event) => {
                    if (!event.isPrimary || event.button !== 0) return;

                    event.currentTarget.setPointerCapture(event.pointerId);
                    if (zoomRef.current > 1) {
                      tapRef.current = null;
                      event.currentTarget.style.transition = "none";
                      dragRef.current = {
                        pointerId: event.pointerId,
                        startX: event.clientX,
                        startY: event.clientY,
                        startPanX: panRef.current.x,
                        startPanY: panRef.current.y,
                      };
                      return;
                    }

                    swipeRef.current = {
                      pointerId: event.pointerId,
                      startX: event.clientX,
                      startY: event.clientY,
                    };
                  }}
                  onPointerMove={(event) => {
                    const drag = dragRef.current;
                    if (!drag || drag.pointerId !== event.pointerId) return;
                    panRef.current = {
                      x: drag.startPanX + event.clientX - drag.startX,
                      y: drag.startPanY + event.clientY - drag.startY,
                    };
                    applyImageTransform();
                  }}
                  onPointerUp={(event) => {
                    const drag = dragRef.current;
                    if (drag?.pointerId === event.pointerId) {
                      dragRef.current = null;
                      event.currentTarget.style.transition = prefersReducedMotion
                        ? "none"
                        : "transform 150ms ease-out";
                      event.currentTarget.releasePointerCapture(event.pointerId);
                      return;
                    }

                    const swipe = swipeRef.current;
                    if (!swipe || swipe.pointerId !== event.pointerId) return;
                    swipeRef.current = null;

                    const deltaX = event.clientX - swipe.startX;
                    const deltaY = event.clientY - swipe.startY;
                    const direction = getPhotoSwipeDirection(
                      deltaX,
                      deltaY,
                      zoomRef.current > 1
                    );

                    if (direction) {
                      tapRef.current = null;
                      if (direction === "left") handleNextZoom();
                      else handlePrevZoom();
                      return;
                    }

                    if (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10) {
                      tapRef.current = null;
                      return;
                    }

                    const now = Date.now();
                    const previousTap = tapRef.current;
                    if (
                      previousTap &&
                      now - previousTap.time < 350 &&
                      Math.hypot(
                        event.clientX - previousTap.x,
                        event.clientY - previousTap.y
                      ) < 32
                    ) {
                      tapRef.current = null;
                      updateZoom(2);
                      return;
                    }

                    tapRef.current = {
                      time: now,
                      x: event.clientX,
                      y: event.clientY,
                    };
                  }}
                  onPointerCancel={(event) => {
                    swipeRef.current = null;
                    tapRef.current = null;
                    if (dragRef.current?.pointerId !== event.pointerId) return;
                    dragRef.current = null;
                    event.currentTarget.style.transition = prefersReducedMotion
                      ? "none"
                      : "transform 150ms ease-out";
                  }}
                  onWheel={(event) => {
                    event.preventDefault();
                    updateZoom(zoomRef.current + (event.deltaY < 0 ? 0.25 : -0.25));
                  }}
                />
              </motion.div>

              {/* Next Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNextZoom();
                }}
                className={`absolute right-0 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-zinc-900/95 text-white transition-all duration-200 motion-reduce:transition-none hover:bg-zinc-800 active:bg-zinc-700 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-2 ${
                  viewerControlsVisible
                    ? "opacity-100"
                    : "pointer-events-none opacity-0"
                }`}
                aria-label="Next photo"
              >
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            {/* Bottom Caption Info */}
            <div className="relative z-20 w-full max-w-3xl space-y-2 pb-1 text-center text-xs leading-relaxed text-white/90 sm:text-sm">
              <div
                className={`relative z-30 flex flex-wrap items-center justify-center gap-2 transition-all duration-200 motion-reduce:transition-none focus-within:pointer-events-auto focus-within:opacity-100 ${
                  viewerControlsVisible
                    ? "opacity-100"
                    : "pointer-events-none opacity-0"
                }`}
              >
                <button
                  type="button"
                  onClick={() => updateZoom(zoomLevel - 0.25)}
                  disabled={zoomLevel <= 1}
                  aria-label="Zoom out"
                  title="Zoom out (minus key)"
                  className="flex h-11 w-11 items-center justify-center rounded-md border border-white/30 bg-zinc-900/95 text-white transition-colors hover:bg-zinc-800 active:bg-zinc-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ZoomOut aria-hidden="true" className="h-4 w-4" />
                </button>
                <span className="min-w-12 text-xs font-mono tabular-nums" aria-live="polite">
                  {Math.round(zoomLevel * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => updateZoom(zoomLevel + 0.25)}
                  disabled={zoomLevel >= 4}
                  aria-label="Zoom in"
                  title="Zoom in (plus key)"
                  className="flex h-11 w-11 items-center justify-center rounded-md border border-white/30 bg-zinc-900/95 text-white transition-colors hover:bg-zinc-800 active:bg-zinc-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ZoomIn aria-hidden="true" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={rotatePhoto}
                  aria-label="Rotate photo 90 degrees clockwise"
                  title="Rotate photo (R key)"
                  className="flex h-11 items-center justify-center gap-1.5 rounded-md border border-white/30 bg-zinc-900/95 px-2.5 text-xs text-white transition-colors hover:bg-zinc-800 active:bg-zinc-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <RotateCw aria-hidden="true" className="h-4 w-4" />
                  <span>Rotate</span>
                </button>
                <button
                  type="button"
                  onClick={resetViewerTransform}
                  disabled={zoomLevel === 1 && rotation === 0}
                  title="Reset view (0 key)"
                  className="flex h-11 items-center justify-center rounded-md border border-white/30 bg-zinc-900/95 px-2.5 text-xs text-white transition-colors hover:bg-zinc-800 active:bg-zinc-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Fit
                </button>
              </div>
              {filteredPhotos[zoomIndex].description && (
                <p className="mx-auto max-h-[16dvh] overflow-y-auto px-2 text-sm font-medium leading-relaxed sm:max-h-24">
                  {filteredPhotos[zoomIndex].description}
                </p>
              )}
              {filteredPhotos[zoomIndex].music && (
                <div className="mx-auto flex min-h-11 items-center gap-2 rounded-md border border-white/20 bg-black/30 px-3 text-left">
                  {filteredPhotos[zoomIndex].music?.artworkUrl && (
                    <img
                      src={filteredPhotos[zoomIndex].music.artworkUrl}
                      alt=""
                      width={40}
                      height={40}
                      className="h-10 w-10 shrink-0 object-cover"
                    />
                  )}
                  {filteredPhotos[zoomIndex].music?.sourceUrl ? (
                    <a
                      href={filteredPhotos[zoomIndex].music?.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0"
                    >
                      <span className="block truncate text-xs font-semibold text-white">
                        {filteredPhotos[zoomIndex].music?.title}
                      </span>
                      <span className="block truncate text-[10px] text-white/70">
                        {filteredPhotos[zoomIndex].music?.artist}
                      </span>
                    </a>
                  ) : (
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-white">
                        {filteredPhotos[zoomIndex].music?.title}
                      </span>
                      <span className="block truncate text-[10px] text-white/70">
                        {filteredPhotos[zoomIndex].music?.artist}
                      </span>
                    </span>
                  )}
                </div>
              )}
              {filteredPhotos[zoomIndex].tags && filteredPhotos[zoomIndex].tags.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1">
                  {filteredPhotos[zoomIndex].tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded bg-white/10 px-2 py-0.5 text-[9px] font-bold text-white uppercase tracking-wider"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              <div className="pt-1 font-mono text-[10px] tracking-wider text-white/70">
                {zoomIndex + 1} / {filteredPhotos.length} · Swipe or arrows browse, double-tap/click zoom, +/- zoom, R rotate, 0 fit
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  const [photos, albums] = await Promise.all([getPhotos(), getPhotoAlbums()]);
  return {
    props: {
      photos,
      albums,
    },
  };
};
