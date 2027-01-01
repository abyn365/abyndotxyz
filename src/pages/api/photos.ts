import type { NextApiRequest, NextApiResponse } from "next";
import { getAdminSession, verifyCsrfRequest } from "../../lib/auth";
import { getPhotoById, getPhotos, savePhoto, deletePhoto } from "../../lib/photos";
import type { Photo } from "../../lib/photos";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const method = req.method;

  if (method === "GET") {
    try {
      const photos = await getPhotos();
      return res.status(200).json({
        success: true,
        photos: photos.map((photo) => {
          const publicPhoto = { ...photo };
          delete publicPhoto.music;
          return publicPhoto;
        }),
      });
    } catch (error) {
      console.error("Failed to list photos:", error);
      return res.status(500).json({ success: false, error: "Failed to load photos" });
    }
  }

  if (method === "POST" || method === "DELETE") {
    // 1. Verify CSRF
    const isCsrfValid = await verifyCsrfRequest(req);
    if (!isCsrfValid) {
      return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
    }

    // 2. Verify Admin Session
    const adminSession = await getAdminSession(req);
    if (!adminSession) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }

    if (method === "POST") {
      const { id, url, title, location, description, aspectRatio, tags, album, takenAt } = req.body;

      if (typeof url !== "string" || !url.trim()) {
        return res.status(400).json({ success: false, error: "Photo URL is required" });
      }

      try {
        const photoId = id || crypto.randomUUID();
        const existingPhoto = typeof id === "string" ? await getPhotoById(id) : null;
        const automaticDate = existingPhoto?.takenAt ?? existingPhoto?.createdAt ?? Date.now();
        const photoDate = typeof takenAt === "number" && Number.isFinite(takenAt)
          ? takenAt
          : automaticDate;
        const newPhoto: Photo = {
          id: photoId,
          url: url.trim(),
          title: typeof title === "string" ? title.trim() : "",
          location: typeof location === "string" ? location.trim() : "",
          description: (description || "").trim(),
          aspectRatio: parseFloat(aspectRatio) || 1.0,
          tags: Array.isArray(tags) ? tags : [],
          album: typeof album === "string" ? album.trim() : undefined,
          createdAt: existingPhoto?.createdAt ?? Date.now(),
          takenAt: photoDate,
        };

        await savePhoto(newPhoto);
        try {
          await res.revalidate("/photos");
        } catch (err) {
          console.error("Failed to revalidate /photos:", err);
        }
        return res.status(200).json({ success: true, photo: newPhoto });
      } catch (error) {
        console.error("Failed to save photo:", error);
        return res.status(500).json({ success: false, error: "Failed to save photo to storage" });
      }
    }

    if (method === "DELETE") {
      const { id } = req.body;

      if (!id) {
        return res.status(400).json({ success: false, error: "Photo ID is required for deletion" });
      }

      try {
        await deletePhoto(id);
        try {
          await res.revalidate("/photos");
        } catch (err) {
          console.error("Failed to revalidate /photos:", err);
        }
        return res.status(200).json({ success: true });
      } catch (error) {
        console.error("Failed to delete photo:", error);
        return res.status(500).json({ success: false, error: "Failed to delete photo from storage" });
      }
    }
  }

  return res.status(405).json({ success: false, error: "Method not allowed" });
}
