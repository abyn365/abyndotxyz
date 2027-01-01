import { kv } from "./kv";

export interface Photo {
  id: string;
  url: string;
  title?: string;
  location?: string;
  description: string;
  aspectRatio: number;
  tags?: string[];
  album?: string;
  takenAt?: number;
  music?: {
    videoId?: string;
    title: string;
    artist: string;
    artworkUrl?: string;
    sourceUrl?: string;
    startMs?: number;
  } | null;
  createdAt: number;
  blurDataUrl?: string;
}

export interface PhotoAlbum {
  slug: string;
  name: string;
  coverPhotoId?: string;
}

export async function getPhotos(): Promise<Photo[]> {
  const index = (await kv.get<Photo[]>("photos:index")) || [];

  return index.sort((a, b) => (b.takenAt ?? b.createdAt) - (a.takenAt ?? a.createdAt));
}

export function slugifyAlbum(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export async function getPhotoAlbums(): Promise<PhotoAlbum[]> {
  const [storedAlbums, photos] = await Promise.all([
    kv.get<PhotoAlbum[]>("photos:albums"),
    getPhotos(),
  ]);
  const albums = new Map<string, PhotoAlbum>();
  const usedSlugs = new Set<string>();

  for (const album of storedAlbums ?? []) {
    if (!album.slug || !album.name) continue;
    albums.set(album.slug, album);
    usedSlugs.add(album.slug);
  }

  for (const photo of photos) {
    const name = photo.album?.trim();
    if (!name || [...albums.values()].some((album) => album.name === name)) continue;

    const baseSlug = slugifyAlbum(name) || "album";
    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug)) slug = `${baseSlug}-${suffix++}`;
    usedSlugs.add(slug);
    albums.set(slug, { slug, name });
  }

  return [...albums.values()].map((album) => {
    const coverIsValid = photos.some(
      (photo) => photo.id === album.coverPhotoId && photo.album === album.name
    );
    const fallbackCover = photos.find((photo) => photo.album === album.name);
    return {
      ...album,
      coverPhotoId: coverIsValid
        ? album.coverPhotoId
        : fallbackCover?.id,
    };
  });
}

export async function getPhotoAlbum(slug: string): Promise<PhotoAlbum | null> {
  return (await getPhotoAlbums()).find((album) => album.slug === slug) ?? null;
}

export async function savePhotoAlbum(album: PhotoAlbum): Promise<void> {
  const existingAlbum = await getPhotoAlbum(album.slug);
  if (existingAlbum && existingAlbum.name !== album.name) {
    await kv.update<Photo[]>(
      "photos:index",
      (photos) =>
        photos.map((photo) =>
          photo.album === existingAlbum.name
            ? { ...photo, album: album.name }
            : photo
        ),
      []
    );
  }
  await kv.update<PhotoAlbum[]>(
    "photos:albums",
    (albums) => [
      ...albums.filter((existing) => existing.slug !== album.slug),
      album,
    ],
    []
  );
}

export async function deletePhotoAlbum(slug: string): Promise<void> {
  const album = await getPhotoAlbum(slug);
  if (!album) return;

  await kv.update<Photo[]>(
    "photos:index",
    (photos) =>
      photos.map((photo) =>
        photo.album === album.name ? { ...photo, album: undefined } : photo
      ),
    []
  );
  await kv.update<PhotoAlbum[]>(
    "photos:albums",
    (albums) => albums.filter((existing) => existing.slug !== slug),
    []
  );
}

export async function getPhotoById(id: string): Promise<Photo | null> {
  const photos = await getPhotos();
  return photos.find((p) => p.id === id) || null;
}

export async function savePhoto(photo: Photo): Promise<void> {
  await kv.update<Photo[]>(
    "photos:index",
    (photos) => {
      const existingIndex = photos.findIndex((item) => item.id === photo.id);
      if (existingIndex > -1) {
        return photos.map((item, index) =>
          index === existingIndex ? { ...item, ...photo, music: item.music } : item
        );
      }
      return [...photos, photo];
    },
    []
  );
}

export async function deletePhoto(id: string): Promise<void> {
  await kv.update<Photo[]>(
    "photos:index",
    (photos) => photos.filter((photo) => photo.id !== id),
    []
  );
}
