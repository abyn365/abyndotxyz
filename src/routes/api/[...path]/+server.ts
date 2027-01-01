import type { RequestHandler } from "@sveltejs/kit";
import {
  createLegacyRequest,
  createLegacyResponse,
  toWebResponse,
  type LegacyHandler,
} from "#lib/legacy-api";

const endpointModules = import.meta.glob<{ default: LegacyHandler }>(
  "/src/pages/api/**/*.ts",
  { eager: true }
);

function routeDefinition(file: string) {
  const route = file
    .replace(/^\/src\/pages\/api\//, "")
    .replace(/\.ts$/, "")
    .replace(/\/index$/, "");
  const params: Array<{ name: string; catchAll: boolean }> = [];
  const parts = route.split("/").filter(Boolean);
  const pattern = parts.map((part) => {
    const catchAll = part.match(/^\[\.\.\.(.+)\]$/);
    if (catchAll) {
      params.push({ name: catchAll[1], catchAll: true });
      return "(.+)";
    }
    const dynamic = part.match(/^\[(.+)\]$/);
    if (dynamic) {
      params.push({ name: dynamic[1], catchAll: false });
      return "([^/]+)";
    }
    return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });
  return { regex: new RegExp(`^/${pattern.join("/")}/?$`), params };
}

const endpoints = Object.entries(endpointModules).map(([file, module]) => ({
  ...routeDefinition(file),
  handler: module.default,
}));

export const fallback: RequestHandler = async (event) => {
  const { request, url } = event;
  const route = `/${url.pathname.slice("/api/".length)}`;
  const decodedSegments = route.split("/").map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  const decodedRoute = decodedSegments.join("/");
  const endpoint = endpoints
    .map((candidate) => {
      const match = decodedRoute.match(candidate.regex);
      if (!match) return null;
      const params = Object.fromEntries(
        candidate.params.map((name, index) => {
          const value = match[index + 1];
          return [name.name, name.catchAll ? value.split("/") : value];
        })
      );
      return { ...candidate, params };
    })
    .find(Boolean);

  if (!endpoint) return new Response("Not found", { status: 404 });

  let legacyRequest;
  try {
    let clientIp = request.headers.get("cf-connecting-ip") || undefined;
    if (!clientIp) {
      try {
        clientIp = event.getClientAddress();
      } catch (error) {
        console.error("[IP security] Could not resolve API request address:", error);
      }
    }
    legacyRequest = await createLegacyRequest(request, endpoint.params, clientIp);
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }
  const legacyResponse = createLegacyResponse();
  await endpoint.handler(legacyRequest, legacyResponse);
  return toWebResponse(legacyResponse);
};
