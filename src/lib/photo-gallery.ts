export interface GalleryPhoto {
  id: string;
  url: string;
  description: string;
  aspectRatio: number;
  album?: string;
  tags?: string[];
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
