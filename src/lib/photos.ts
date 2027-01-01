import { kv } from "./kv";

export interface Photo {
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

export async function getPhotos(): Promise<Photo[]> {
  const index = (await kv.get<Photo[]>("photos:index")) || [];

  // Sort newest first
  return index.sort((a, b) => b.createdAt - a.createdAt);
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
        return photos.map((item, index) => index === existingIndex ? photo : item);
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
