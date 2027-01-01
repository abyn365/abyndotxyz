import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import type {
  CloudflareBindings,
  D1Database,
  D1PreparedStatement,
  D1Result,
} from "./cloudflare";

interface D1ApiResponse<Row> {
  success: boolean;
  errors?: Array<{ message?: string }>;
  result?: Array<{
    success: boolean;
    results?: Row[];
    meta?: { changes?: number };
  }>;
}

interface D1ApiOptions {
  accountId: string;
  databaseId: string;
  apiToken: string;
  fetcher?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

export function createD1ApiDatabase({
  accountId,
  databaseId,
  apiToken,
  fetcher = fetch,
}: D1ApiOptions): D1Database {
  async function execute<Row>(
    query: string,
    values: unknown[]
  ): Promise<D1Result<Row>> {
    const response = await fetcher(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sql: query, params: values }),
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!response.ok) {
      throw new Error(`Cloudflare D1 API returned HTTP ${response.status}`);
    }

    const payload = (await response.json()) as D1ApiResponse<Row>;
    const result = payload.result?.[0];
    if (!payload.success || !result?.success) {
      throw new Error(
        payload.errors?.map((error) => error.message).filter(Boolean).join("; ") ||
          "Cloudflare D1 query failed."
      );
    }
    return {
      success: true,
      results: result.results,
      meta: result.meta,
    };
  }

  return {
    prepare(query) {
      let values: unknown[] = [];
      const statement: D1PreparedStatement = {
        bind(...nextValues) {
          values = nextValues;
          return statement;
        },
        async first<Row>() {
          const result = await execute<Row>(query, values);
          return result.results?.[0] ?? null;
        },
        all: <Row>() => execute<Row>(query, values),
        run: () => execute(query, values),
      };
      return statement;
    },
    batch: (statements) =>
      Promise.all(statements.map((statement) => statement.run())),
  };
}

function createR2ApiBucket(
  accountId: string,
  accessKeyId: string,
  secretAccessKey: string,
  bucketName: string
): CloudflareBindings["MEDIA"] {
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  return {
    async put(key, value, options) {
      const body =
        typeof value === "string" || value instanceof Blob
          ? value
          : value instanceof ArrayBuffer
            ? Buffer.from(value)
            : ArrayBuffer.isView(value)
              ? Buffer.from(value.buffer, value.byteOffset, value.byteLength)
              : value instanceof ReadableStream
                ? Readable.from(value as AsyncIterable<Uint8Array>)
                : value;
      await client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: key,
          Body: body,
          ContentType: options?.httpMetadata?.contentType,
        })
      );
    },
    async get(key) {
      const response = await client.send(
        new GetObjectCommand({ Bucket: bucketName, Key: key })
      );
      if (!response.Body) return null;
      const body = response.Body;
      return {
        arrayBuffer: async () => {
          const bytes = await body.transformToByteArray();
          const result = new ArrayBuffer(bytes.byteLength);
          new Uint8Array(result).set(bytes);
          return result;
        },
        httpMetadata: response.ContentType
          ? { contentType: response.ContentType }
          : undefined,
        httpEtag: response.ETag || "",
      };
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
    },
  };
}

export function createRenderBindings(
  env: NodeJS.ProcessEnv
): CloudflareBindings {
  const required = {
    CF_ACCOUNT_ID: env.CF_ACCOUNT_ID,
    CF_D1_DATABASE_ID: env.CF_D1_DATABASE_ID,
    CF_API_TOKEN: env.CF_API_TOKEN,
    R2_ACCESS_KEY_ID: env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: env.R2_BUCKET_NAME,
  };
  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length) {
    throw new Error(
      `Render storage is not fully configured. Missing: ${missing.join(", ")}.`
    );
  }

  return {
    DB: createD1ApiDatabase({
      accountId: required.CF_ACCOUNT_ID!,
      databaseId: required.CF_D1_DATABASE_ID!,
      apiToken: required.CF_API_TOKEN!,
    }),
    MEDIA: createR2ApiBucket(
      required.CF_ACCOUNT_ID!,
      required.R2_ACCESS_KEY_ID!,
      required.R2_SECRET_ACCESS_KEY!,
      required.R2_BUCKET_NAME!
    ),
    VPNAPI_API_KEY: env.VPNAPI_API_KEY,
  };
}
