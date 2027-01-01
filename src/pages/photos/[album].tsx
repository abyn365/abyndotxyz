import type { GetServerSideProps } from "next";
import PhotosPage, { PhotosPageProps } from "../photos";
import { getPhotoAlbum, getPhotoAlbums, getPhotos } from "../../lib/photos";

export default PhotosPage;

export const getServerSideProps: GetServerSideProps<PhotosPageProps> = async ({
  params,
}) => {
  const slug = typeof params?.album === "string" ? params.album : "";
  const [album, photos, albums] = await Promise.all([
    getPhotoAlbum(slug),
    getPhotos(),
    getPhotoAlbums(),
  ]);
  if (!album) return { notFound: true };

  return {
    props: {
      album,
      albums,
      photos: photos.filter((photo) => photo.album === album.name),
    },
  };
};
