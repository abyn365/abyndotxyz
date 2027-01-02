import { describe, expect, it } from "bun:test";
import {
  advancePhotoCarouselScroll,
  buildPhotoGalleryItems,
  filterPhotoGalleryItems,
  getPhotoCarouselScrollTarget,
  type GalleryPhoto,
} from "../lib/photo-gallery";

const photo = (id: string, album?: string): GalleryPhoto => ({
  id,
  url: `/${id}.jpg`,
  description: id,
  aspectRatio: 1,
  album,
});

describe("photo gallery grouping", () => {
  it("moves the carousel continuously and wraps at the end", () => {
    expect(advancePhotoCarouselScroll(100, 300, 16)).toBeCloseTo(100.64);
    expect(advancePhotoCarouselScroll(300, 300, 16)).toBe(0);
    expect(advancePhotoCarouselScroll(0, 0, 16)).toBe(0);
  });

  it("reaches the final card before wrapping the carousel", () => {
    expect(getPhotoCarouselScrollTarget("next", 180, 250, 180)).toBe(250);
    expect(getPhotoCarouselScrollTarget("next", 250, 250, 180)).toBe(0);
    expect(getPhotoCarouselScrollTarget("previous", 0, 250, 180)).toBe(250);
  });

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

  it("searches album members and individual photo metadata", () => {
    const cover = { ...photo("crossing-1", "Tokyo"), title: "Umbrellas in bloom", location: "Harajuku" };
    const photos = [cover, photo("rain-2", "Tokyo"), photo("portrait")];
    const albums = [{ slug: "tokyo", name: "Tokyo" }];
    const items = buildPhotoGalleryItems(photos, albums);

    expect(filterPhotoGalleryItems(items, photos, "harajuku")).toHaveLength(1);
    expect(filterPhotoGalleryItems(items, photos, "rain-2")).toHaveLength(1);
    expect(filterPhotoGalleryItems(items, photos, "portrait")).toEqual([
      { type: "photo", photo: photos[2] },
    ]);
  });
});
