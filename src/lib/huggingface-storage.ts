import { AwsClient } from "aws4fetch";

const BUCKET = "abyndotxyz";
const ENDPOINT = "https://ybnk.s3.hf.co";

export async function uploadToHuggingFace(
  key: string,
  body: Uint8Array,
  contentType: string,
  accessKeyId: string,
  secretAccessKey: string,
  customFetch: typeof fetch = fetch,
): Promise<void> {
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: "s3",
    region: "us-east-1",
    retries: 0,
  });
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  const request = await client.sign(`${ENDPOINT}/${BUCKET}/${encodedKey}`, {
    method: "PUT",
    headers: { "content-type": contentType },
    body: new Uint8Array(body).buffer,
  });
  const response = await customFetch(request);
  if (!response.ok) {
    const detail = (await response.text()).replace(/[\r\n]+/g, " ").slice(0, 200);
    throw new Error(`Hugging Face S3 returned HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
  }
}
