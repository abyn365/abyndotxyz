import type { NextApiRequest, NextApiResponse } from "next";
import { getAdminSession, verifyCsrfRequest } from "../../../lib/auth";
import { uploadToHuggingFace } from "../../../lib/huggingface-storage";
import { createMiscObjectKey } from "../../../lib/misc-upload";
import { uploadFile } from "../../../lib/r2";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const HUGGING_FACE_BUCKET = "abyndotxyz";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "40mb",
    },
  },
};

function isValidBase64(value: string): boolean {
  return /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed" });
  }
  if (!(await getAdminSession(req))) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }
  if (req.method === "GET") {
    return res.status(200).json({
      success: true,
      huggingFaceConfigured: Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY),
    });
  }
  if (!(await verifyCsrfRequest(req))) {
    return res.status(403).json({ success: false, error: "Security check failed (CSRF). Please refresh." });
  }

  const { target, fileName, fileType, fileContent } = req.body ?? {};
  if (
    (target !== "r2" && target !== "huggingface") ||
    typeof fileName !== "string" ||
    typeof fileType !== "string" ||
    typeof fileContent !== "string" ||
    !fileName.trim() ||
    !isValidBase64(fileContent)
  ) {
    return res.status(400).json({ success: false, error: "Choose a destination and provide a valid file." });
  }

  const body = Buffer.from(fileContent, "base64");
  if (!body.length || body.length > MAX_FILE_BYTES) {
    return res.status(413).json({ success: false, error: "Files must be 25 MB or smaller and non-empty." });
  }
  const contentType = /^[\w!#$&^_.+-]+\/[\w!#$&^_.+-]+$/.test(fileType)
    ? fileType
    : "application/octet-stream";
  const key = createMiscObjectKey(fileName);

  try {
    if (target === "r2") {
      const url = await uploadFile(key, body, contentType);
      return res.status(200).json({ success: true, key, url });
    }

    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
    if (!accessKeyId || !secretAccessKey) {
      return res.status(503).json({ success: false, error: "Hugging Face S3 credentials are not configured on this Worker." });
    }

    await uploadToHuggingFace(key, body, contentType, accessKeyId, secretAccessKey);
    return res.status(200).json({
      success: true,
      key,
      uri: `hf://buckets/ybnk/${HUGGING_FACE_BUCKET}/${key}`,
    });
  } catch (error) {
    console.error(`Miscellaneous upload to ${target} failed:`, error);
    if (target === "huggingface") {
      const errorName = error instanceof Error && /^[\w.-]+$/.test(error.name)
        ? error.name
        : "RequestError";
      const metadata = error instanceof Error && "$metadata" in error
        ? error.$metadata as { httpStatusCode?: unknown }
        : undefined;
      const status = typeof metadata?.httpStatusCode === "number"
        ? `, HTTP ${metadata.httpStatusCode}`
        : "";
      const errorMessage = error instanceof Error ? error.message : String(error);
      const safeMessage = errorMessage.replace(/[\r\n]+/g, " ").slice(0, 200);
      return res.status(502).json({
        success: false,
        error: `Hugging Face S3 upload failed (${errorName}${status}): ${safeMessage}. Check the generated S3 credentials have write access to ybnk/abyndotxyz.`,
      });
    }
    return res.status(500).json({ success: false, error: "Upload failed; check the storage configuration and try again." });
  }
}
