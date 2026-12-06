import { kv } from "./kv";

export interface Photo {
  id: string;
  url: string;
  description: string;
  aspectRatio: number;
  tags?: string[];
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
  const photos = await getPhotos();
  const existingIndex = photos.findIndex((p) => p.id === photo.id);
  
  if (existingIndex > -1) {
    photos[existingIndex] = photo;
  } else {
    photos.push(photo);
  }

  await kv.set("photos:index", photos);
}

export async function deletePhoto(id: string): Promise<void> {
  const photos = await getPhotos();
  const filteredPhotos = photos.filter((p) => p.id !== id);

  await kv.set("photos:index", filteredPhotos);
}
