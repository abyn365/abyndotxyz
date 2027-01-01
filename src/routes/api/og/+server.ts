import { createOgImage } from "#lib/og-image";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
  const image = createOgImage({
    title: url.searchParams.get("title") ?? "abyn",
    subtitle: url.searchParams.get("sub") ?? "// building in silence",
    label: "",
  });
  return new Response(image, {
    headers: {
      "Cache-Control": "public, max-age=60",
      "Content-Type": "image/svg+xml; charset=utf-8",
    },
  });
};
