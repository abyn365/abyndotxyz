import type { GetServerSideProps } from "next";

export const getServerSideProps: GetServerSideProps = async () => ({
  redirect: {
    destination: "/#now-playing",
    permanent: false,
  },
});

export default function MusicPage() {
  return null;
}
