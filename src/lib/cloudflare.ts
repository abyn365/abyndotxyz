export interface D1Result<Row> {
  results?: Row[];
  success: boolean;
  meta?: { changes?: number };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<Row>(): Promise<Row | null>;
  all<Row>(): Promise<D1Result<Row>>;
  run(): Promise<D1Result<unknown>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]>;
}

interface R2Object {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
  httpEtag: string;
}

interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | Blob | string | ReadableStream,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2Object | null>;
  delete(key: string): Promise<void>;
}

export interface CloudflareBindings {
  DB: D1Database;
  MEDIA: R2Bucket;
  VPNAPI_API_KEY?: string;
}

export async function getCloudflareBindings(): Promise<CloudflareBindings> {
  const testContext = (
    globalThis as typeof globalThis & {
      [key: symbol]: { env?: CloudflareBindings } | undefined;
    }
  )[Symbol.for("__cloudflare-context__")];
  const env = testContext?.env ?? (await import("cloudflare:workers")).env;

  if (!env?.DB || !env.MEDIA) {
    throw new Error("Cloudflare D1 and R2 bindings are unavailable for this request.");
  }
  return env;
}
