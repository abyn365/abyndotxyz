import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { FetchHttpHandler } from "@smithy/fetch-http-handler";

const BUCKET = "abyndotxyz";

export async function uploadToHuggingFace(
  key: string,
  body: Uint8Array,
  contentType: string,
  accessKeyId: string,
  secretAccessKey: string,
  customFetch: typeof fetch = fetch,
): Promise<void> {
  const client = new S3Client({
    endpoint: "https://ybnk.s3.hf.co",
    region: "us-east-1",
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    requestHandler: new FetchHttpHandler({ customFetch }),
    credentials: { accessKeyId, secretAccessKey },
  });
  await client.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: body,
    ContentType: contentType,
  }));
}
