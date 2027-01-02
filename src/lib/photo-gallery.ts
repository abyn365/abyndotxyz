export interface GalleryPhoto {
  id: string;
  url: string;
  title?: string;
  location?: string;
  description: string;
  aspectRatio: number;
  album?: string;
  tags?: string[];
  takenAt?: number;
  createdAt?: number;
}

export interface GalleryAlbum {
  slug: string;
  name: string;
  coverPhotoId?: string;
}

export type PhotoGalleryItem =
  | { type: "photo"; photo: GalleryPhoto }
  | {
      type: "album";
      album: GalleryAlbum;
      previewPhotos: GalleryPhoto[];
      photoCount: number;
    };

export function getPhotoCarouselScrollTarget(
  direction: "previous" | "next",
  scrollLeft: number,
  maxScroll: number,
  step: number,
): number {
  const end = Math.max(0, maxScroll);
  const current = Math.max(0, Math.min(scrollLeft, end));
  if (direction === "next") {
    return current >= end - 2 ? 0 : Math.min(current + step, end);
  }
  return current <= 2 ? end : Math.max(current - step, 0);
}

export function advancePhotoCarouselScroll(
  scrollLeft: number,
  maxScroll: number,
  elapsedMilliseconds: number,
): number {
  const end = Math.max(0, maxScroll);
  const current = Math.max(0, Math.min(scrollLeft, end));
  if (end === 0 || current >= end - 1) return 0;
  return Math.min(end, current + Math.max(0, elapsedMilliseconds) * 0.04);
}

export function wrapPhotoCarouselScroll(
  scrollLeft: number,
  loopWidth: number,
  baseOffset = 0,
): number {
  if (!Number.isFinite(loopWidth) || loopWidth <= 0) return 0;
  const normalized = (((scrollLeft - baseOffset) % loopWidth) + loopWidth) % loopWidth;
  return baseOffset + normalized;
}

export function getInfinitePhotoCarouselScrollTarget(
  direction: "previous" | "next",
  scrollLeft: number,
  loopWidth: number,
  step: number,
  baseTarget?: number,
  maxScroll?: number,
): { start: number; target: number } {
  if (!Number.isFinite(loopWidth) || loopWidth <= 0) {
    return { start: 0, target: 0 };
  }

  const delta = Math.max(0, step);
  const anchor = baseTarget ?? scrollLeft;
  let start = scrollLeft;
  let target = direction === "next" ? anchor + delta : anchor - delta;

  // Keep rapid clicks from queuing more than one full loop ahead or behind
  while (target - start > loopWidth) target -= loopWidth;
  while (start - target > loopWidth) target += loopWidth;

  // Shift both positions by full loop multiples so crossing either edge stays inside [0, maxScroll]
  while (Math.min(start, target) < 0) {
    start += loopWidth;
    target += loopWidth;
  }

  if (typeof maxScroll === "number" && Number.isFinite(maxScroll)) {
    const limit = Math.max(0, maxScroll);
    while (
      Math.max(start, target) > limit &&
      Math.min(start, target) - loopWidth >= 0
    ) {
      start -= loopWidth;
      target -= loopWidth;
    }
    if (Math.max(start, target) > limit) {
      target = Math.max(0, Math.min(target, limit));
      start = Math.max(0, Math.min(start, limit));
    }
  } else {
    while (Math.min(start, target) >= loopWidth * 2) {
      start -= loopWidth;
      target -= loopWidth;
    }
  }

  return { start, target };
}

export function advanceInfinitePhotoCarouselScroll(
  scrollLeft: number,
  loopWidth: number,
  elapsedMilliseconds: number,
  baseOffset = 0,
): number {
  if (!Number.isFinite(loopWidth) || loopWidth <= 0) return 0;
  const next = scrollLeft + Math.max(0, elapsedMilliseconds) * 0.04;
  return wrapPhotoCarouselScroll(next, loopWidth, baseOffset);
}

function photoMatchesQuery(photo: GalleryPhoto, query: string): boolean {
  const date = photo.takenAt ?? photo.createdAt;
  const searchable = [
    photo.id,
    photo.url,
    photo.title,
    photo.location,
    photo.description,
    photo.album,
    ...(photo.tags ?? []),
    date ? new Date(date).toISOString().slice(0, 10) : "",
    date ? new Date(date).getFullYear() : "",
  ].join(" ").toLocaleLowerCase();
  return searchable.includes(query);
}

export function filterPhotoGalleryItems(
  items: PhotoGalleryItem[],
  photos: GalleryPhoto[],
  query: string,
): PhotoGalleryItem[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return items;

  return items.filter((item) => {
    if (item.type === "photo") return photoMatchesQuery(item.photo, normalizedQuery);
    return `${item.album.name} ${item.album.slug}`.toLocaleLowerCase().includes(normalizedQuery) ||
      photos.some((photo) => photo.album?.trim() === item.album.name && photoMatchesQuery(photo, normalizedQuery));
  });
}

export function buildPhotoGalleryItems(
  photos: GalleryPhoto[],
  albums: GalleryAlbum[],
): PhotoGalleryItem[] {
  const albumsByName = new Map(albums.map((album) => [album.name, album]));
  const representedAlbums = new Set<string>();
  const items: PhotoGalleryItem[] = [];

  for (const photo of photos) {
    const name = photo.album?.trim();
    if (!name) {
      items.push({ type: "photo", photo });
      continue;
    }

    const album = albumsByName.get(name);
    if (!album) {
      items.push({ type: "photo", photo });
      continue;
    }
    if (representedAlbums.has(album.slug)) continue;
    representedAlbums.add(album.slug);

    const albumPhotos = photos.filter((item) => item.album?.trim() === album.name);
    const cover = albumPhotos.find((item) => item.id === album.coverPhotoId) ?? albumPhotos[0];
    if (!cover) continue;

    items.push({
      type: "album",
      album,
      previewPhotos: [cover, ...albumPhotos.filter((item) => item.id !== cover.id)].slice(0, 4),
      photoCount: albumPhotos.length,
    });
  }

  return items;
}