import type { RequestHandler } from "@sveltejs/kit";

export const GET: RequestHandler = () =>
  new Response("ok", {
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" },
  });
