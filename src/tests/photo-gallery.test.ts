import { describe, expect, it } from "bun:test";
import { buildPhotoGalleryItems, type GalleryPhoto } from "../lib/photo-gallery";

const photo = (id: string, album?: string): GalleryPhoto => ({
  id,
  url: `/${id}.jpg`,
  description: id,
  aspectRatio: 1,
  album,
});

describe("photo gallery grouping", () => {
  it("shows each album once with a cover and up to four previews", () => {
    const photos = [
      photo("cover", "Wrapped 2026"),
      photo("solo"),
      photo("second", "Wrapped 2026"),
      photo("third", "Wrapped 2026"),
      photo("fourth", "Wrapped 2026"),
      photo("fifth", "Wrapped 2026"),
    ];

    expect(
      buildPhotoGalleryItems(photos, [{
        slug: "wrapped-2026",
        name: "Wrapped 2026",
        coverPhotoId: "cover",
      }])
    ).toEqual([
      {
        type: "album",
        album: { slug: "wrapped-2026", name: "Wrapped 2026", coverPhotoId: "cover" },
        previewPhotos: photos.filter((item) => item.album === "Wrapped 2026").slice(0, 4),
        photoCount: 5,
      },
      { type: "photo", photo: photos[1] },
    ]);
  });

  it("keeps an album photo visible if its album metadata is missing", () => {
    expect(buildPhotoGalleryItems([photo("orphan", "Missing album")], [])).toEqual([
      { type: "photo", photo: photo("orphan", "Missing album") },
    ]);
  });
});
