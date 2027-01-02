import type { RequestHandler } from "@sveltejs/kit";
import { getCloudflareBindings } from "#lib/cloudflare";
import { getFromHuggingFace, uploadToHuggingFace } from "#lib/huggingface-storage";
import { getAllowedStorageOrigin, isStorageApiAuthorized, isStorageObjectKey } from "#lib/storage-api";

function corsHeaders(request: Request): Headers | null {
  const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
  const origin = request.headers.get("origin");
  if (!origin) return headers;
  const allowedOrigin = getAllowedStorageOrigin(origin, process.env.MEDIA_STORAGE_ALLOWED_ORIGINS);
  if (!allowedOrigin) return null;

  headers.set("Access-Control-Allow-Origin", allowedOrigin);
  headers.set("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  headers.set("Access-Control-Max-Age", "600");
  return headers;
}

function responseError(request: Request, status: number, error: string): Response {
  return Response.json(
    { error },
    { status, headers: corsHeaders(request) || new Headers({ "Cache-Control": "no-store", Vary: "Origin" }) },
  );
}

function validContentType(value: string | null): string {
  return value && value.length <= 128 && /^[\w!#$&^_.+-]+\/[\w!#$&^_.+-]+$/.test(value)
    ? value
    : "application/octet-stream";
}

function getRequestTarget(request: Request, backend: string | undefined, key: string | undefined) {
  if (backend !== "r2" && backend !== "huggingface") {
    return responseError(request, 404, "Storage backend not found.");
  }
  if (!key || !isStorageObjectKey(key)) {
    return responseError(request, 400, "Only safe keys under misc/ are available.");
  }
  return { backend, key };
}

function isAuthorized(request: Request, storageApiKey: string | undefined): boolean {
  return isStorageApiAuthorized(request.headers.get("authorization"), storageApiKey);
}

const headersFor = (cors: Headers, contentType?: string, etag?: string): Headers => {
  const headers = new Headers(cors);
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Type", contentType || "application/octet-stream");
  if (etag) headers.set("ETag", etag);
  return headers;
};

export const OPTIONS: RequestHandler = async ({ request }) => {
  const headers = corsHeaders(request);
  if (!headers || !request.headers.get("origin")) {
    return responseError(request, 403, "Origin is not allowed.");
  }
  return new Response(null, { status: 204, headers });
};

export const GET: RequestHandler = async ({ request, params }) => {
  const cors = corsHeaders(request);
  if (!cors) return responseError(request, 403, "Origin is not allowed.");
  const storageApiKey = process.env.MEDIA_STORAGE_API_KEY;
  if (!storageApiKey) return responseError(request, 503, "Storage API is not configured.");
  if (!isAuthorized(request, storageApiKey)) return responseError(request, 401, "Unauthorized.");
  const target = getRequestTarget(request, params.backend, params.key);
  if (target instanceof Response) return target;

  try {
    if (target.backend === "r2") {
      const { MEDIA } = await getCloudflareBindings();
      const object = await MEDIA.get(target.key);
      if (!object) return responseError(request, 404, "Object not found.");
      return new Response(await object.arrayBuffer(), {
        headers: headersFor(cors, object.httpMetadata?.contentType, object.httpEtag),
      });
    }

    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
    if (!accessKeyId || !secretAccessKey) {
      return responseError(request, 503, "Hugging Face storage is not configured.");
    }
    const object = await getFromHuggingFace(target.key, accessKeyId, secretAccessKey);
    if (object.status === 404) return responseError(request, 404, "Object not found.");
    if (!object.ok) {
      console.error(`Hugging Face storage read returned HTTP ${object.status}.`);
      return responseError(request, 502, "Storage read failed.");
    }
    return new Response(object.body, {
      headers: headersFor(cors, object.headers.get("content-type") || undefined, object.headers.get("etag") || undefined),
    });
  } catch (error) {
    console.error(`Storage API read failed for ${target.backend}:`, error);
    return responseError(request, 502, "Storage read failed.");
  }
};

export const PUT: RequestHandler = async ({ request, params }) => {
  const cors = corsHeaders(request);
  if (!cors) return responseError(request, 403, "Origin is not allowed.");
  const storageApiKey = process.env.MEDIA_STORAGE_API_KEY;
  if (!storageApiKey) return responseError(request, 503, "Storage API is not configured.");
  if (!isAuthorized(request, storageApiKey)) return responseError(request, 401, "Unauthorized.");
  const target = getRequestTarget(request, params.backend, params.key);
  if (target instanceof Response) return target;

  const contentType = validContentType(request.headers.get("content-type"));
  try {
    if (target.backend === "r2") {
      if (!request.body) return responseError(request, 400, "File body cannot be empty.");
      const { MEDIA } = await getCloudflareBindings();
      await MEDIA.put(target.key, request.body, { httpMetadata: { contentType } });
    } else {
      const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
      const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
      if (!accessKeyId || !secretAccessKey) {
        return responseError(request, 503, "Hugging Face storage is not configured.");
      }
      const body = await request.arrayBuffer();
      if (!body.byteLength) return responseError(request, 400, "File body cannot be empty.");
      await uploadToHuggingFace(target.key, body, contentType, accessKeyId, secretAccessKey);
    }
    return new Response(null, { status: 204, headers: cors });
  } catch (error) {
    console.error(`Storage API write failed for ${target.backend}:`, error);
    return responseError(request, 502, "Storage write failed.");
  }
};
