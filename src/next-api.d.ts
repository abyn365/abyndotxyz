declare module "next" {
  export interface NextApiRequest {
    method?: string;
    url?: string;
    body: any;
    query: Record<string, string | string[] | undefined>;
    cookies?: Record<string, string>;
    headers: import("node:http").IncomingHttpHeaders;
    socket?: { remoteAddress?: string };
  }

  export interface NextApiResponse<T = any> {
    statusCode: number;
    status(code: number): this;
    setHeader(name: string, value: string | string[]): this;
    json(body: T): this;
    send(body: unknown): this;
    end(body?: unknown): this;
    revalidate(path: string): Promise<void>;
  }
}
