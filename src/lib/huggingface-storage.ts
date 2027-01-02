import { AwsClient } from "aws4fetch";

const BUCKET = "abyndotxyz";
const ENDPOINT = "https://ybnk.s3.hf.co";

function createS3Client(accessKeyId: string, secretAccessKey: string): AwsClient {
  return new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: "s3",
    region: "us-east-1",
    retries: 0,
  });
}

function getObjectUrl(key: string): string {
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return `${ENDPOINT}/${BUCKET}/${encodedKey}`;
}

export async function uploadToHuggingFace(
  key: string,
  body: Uint8Array | ArrayBuffer,
  contentType: string,
  accessKeyId: string,
  secretAccessKey: string,
  customFetch: typeof fetch = fetch,
): Promise<void> {
  const request = await createS3Client(accessKeyId, secretAccessKey).sign(getObjectUrl(key), {
    method: "PUT",
    headers: { "content-type": contentType },
    body: body instanceof Uint8Array ? new Uint8Array(body).buffer : body,
  });
  const response = await customFetch(request);
  if (!response.ok) {
    const detail = (await response.text()).replace(/[\r\n]+/g, " ").slice(0, 200);
    throw new Error(`Hugging Face S3 returned HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
  }
}

export async function getFromHuggingFace(
  key: string,
  accessKeyId: string,
  secretAccessKey: string,
  customFetch: typeof fetch = fetch,
): Promise<Response> {
  const request = await createS3Client(accessKeyId, secretAccessKey).sign(getObjectUrl(key), {
    method: "GET",
  });
  return customFetch(request);
}
