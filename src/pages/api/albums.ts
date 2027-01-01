import type { NextApiRequest, NextApiResponse } from "next";
import { getAdminSession, verifyCsrfRequest } from "../../lib/auth";
import {
  deletePhotoAlbum,
  getPhotoAlbums,
  getPhotos,
  savePhotoAlbum,
  slugifyAlbum,
} from "../../lib/photos";
import type { PhotoAlbum } from "../../lib/photos";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === "GET") {
    try {
      return res.status(200).json({ success: true, albums: await getPhotoAlbums() });
    } catch (error) {
      console.error("Failed to list photo albums:", error);
      return res.status(500).json({ success: false, error: "Failed to load albums" });
    }
  }

  if (req.method !== "POST" && req.method !== "DELETE") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }

  if (!(await verifyCsrfRequest(req))) {
    return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
  }
  if (!(await getAdminSession(req))) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }

  try {
    if (req.method === "POST") {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const coverPhotoId =
        typeof req.body?.coverPhotoId === "string" ? req.body.coverPhotoId : undefined;
      const coverWasProvided = Object.hasOwn(req.body ?? {}, "coverPhotoId");
      const requestedSlug =
        typeof req.body?.slug === "string" ? req.body.slug : undefined;
      if (!name || name.length > 80) {
        return res.status(400).json({ success: false, error: "Album name must be 1–80 characters." });
      }

      const albums = await getPhotoAlbums();
      const currentAlbum = albums.find((album) => album.slug === requestedSlug);
      if (albums.some(
        (album) =>
          album.slug !== currentAlbum?.slug &&
          album.name.toLowerCase() === name.toLowerCase()
      )) {
        return res.status(409).json({ success: false, error: "An album with that name already exists." });
      }
      if (coverPhotoId) {
        const coverPhoto = (await getPhotos()).find(
          (photo) => photo.id === coverPhotoId
        );
        if (
          !coverPhoto ||
          coverPhoto.album !== (currentAlbum?.name ?? name)
        ) {
          return res.status(400).json({
            success: false,
            error: "The cover photo must belong to this album.",
          });
        }
      }
      const baseSlug = slugifyAlbum(name) || "album";
      let slug = baseSlug;
      let suffix = 2;
      if (currentAlbum) {
        slug = currentAlbum.slug;
      } else {
        while (albums.some((album) => album.slug === slug)) slug = `${baseSlug}-${suffix++}`;
      }

      const album: PhotoAlbum = {
        slug: currentAlbum?.slug ?? slug,
        name,
        coverPhotoId: coverWasProvided
          ? coverPhotoId || undefined
          : currentAlbum?.coverPhotoId,
      };
      await savePhotoAlbum(album);
      return res.status(200).json({ success: true, album });
    }

    const slug = typeof req.body?.slug === "string" ? req.body.slug : "";
    if (!slug) {
      return res.status(400).json({ success: false, error: "Album slug is required." });
    }
    await deletePhotoAlbum(slug);
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error(`Failed to ${req.method === "POST" ? "save" : "delete"} photo album:`, error);
    return res.status(500).json({ success: false, error: "Album change could not be saved." });
  }
}
