import { describe, expect, it } from "bun:test";
import { uploadToHuggingFace } from "../lib/huggingface-storage";
import { createMiscObjectKey } from "../lib/misc-upload";

describe("Hugging Face bucket uploads", () => {
  it("uses fetch and includes the bucket in the path-style S3 request", async () => {
    let capturedRequest: Request | undefined;
    const customFetch: typeof fetch = Object.assign(
      async (request: RequestInfo | URL) => {
        capturedRequest = request as Request;
        return new Response(null, { status: 200 });
      },
      { preconnect: () => {} },
    );

    await uploadToHuggingFace(
      "misc/test.txt",
      new TextEncoder().encode("test"),
      "text/plain",
      "test-access-key",
      "test-secret-key",
      customFetch,
    );

    const requestUrl = new URL(capturedRequest?.url || "");
    expect(requestUrl.origin + requestUrl.pathname).toBe("https://ybnk.s3.hf.co/abyndotxyz/misc/test.txt");
    expect(capturedRequest?.method).toBe("PUT");
    expect(capturedRequest?.headers.has("authorization")).toBe(true);
  });

  it("reports bounded response details when the bucket rejects an upload", async () => {
    const customFetch: typeof fetch = Object.assign(
      async () => new Response("write access denied", { status: 403 }),
      { preconnect: () => {} },
    );

    await expect(uploadToHuggingFace(
      "misc/test.txt",
      new TextEncoder().encode("test"),
      "text/plain",
      "test-access-key",
      "test-secret-key",
      customFetch,
    )).rejects.toThrow("HTTP 403: write access denied");
  });
});

describe("miscellaneous object keys", () => {
  it("keeps uploaded names inside the misc folder and strips path segments", () => {
    expect(createMiscObjectKey("../../private notes.txt", 1, "id")).toBe(
      "misc/1-id-private_notes.txt",
    );
  });

  it("uses a safe fallback for dot-only file names", () => {
    expect(createMiscObjectKey("..", 1, "id")).toBe("misc/1-id-file");
  });
});
