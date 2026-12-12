/**
 * Server side of image uploads — files saved under public/uploads (server-only):
 * used by the admin hero upload, the agent listing-photo upload and the AI
 * media_upload tool. The limits live in media-rules.ts (shared with the browser).
 */
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { UPLOAD_MAX_BYTES, WEBP_PIPELINE, formatBytes } from "./media-rules";
import { ServiceError } from "@/lib/services/service-utils";

export { UPLOAD_MAX_BYTES, WEBP_PIPELINE };

export const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

/** A refused upload; message is safe to show, status is the HTTP status the routes answer with. */
export class UploadError extends ServiceError {}

/**
 * WebP magic bytes: "RIFF" .... "WEBP" — guarantees nothing but a real WebP
 * ever lands in public/uploads.
 */
export function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return riff === "RIFF" && webp === "WEBP";
}

const SAFE_FILE_NAME = /^[a-z0-9][a-z0-9-]*\.webp$/i;

/**
 * The one place that stores an upload: checks it is not empty, at most 2 MB and a real WebP, writes
 * it to public/uploads/<fileName> and returns its public URL ("/uploads/<fileName>").
 * `label` names the file in error messages (e.g. the original file name).
 * Throws UploadError (400 empty, 413 too large, 415 not WebP).
 */
export async function saveWebpUpload(bytes: Uint8Array, fileName: string, label = "The image"): Promise<string> {
  if (!SAFE_FILE_NAME.test(fileName)) throw new Error(`Unsafe upload file name "${fileName}"`);
  if (bytes.length === 0) throw new UploadError(`${label} is empty.`, 400);
  if (bytes.length > UPLOAD_MAX_BYTES) {
    throw new UploadError(`${label} exceeds the 2 MB limit after WebP conversion (${formatBytes(bytes.length)}). Try a smaller source image.`, 413);
  }
  if (!isWebp(bytes)) throw new UploadError(`${label} is not a valid WebP image — images are converted to WebP before upload.`, 415);
  await mkdir(UPLOADS_DIR, { recursive: true });
  await writeFile(path.join(UPLOADS_DIR, fileName), bytes);
  return `/uploads/${fileName}`;
}

/** Convert any supported image to WebP under the target size (same steps as the browser pipeline in webp-client.ts). */
export async function encodeWebpLikeClient(input: Buffer): Promise<{ bytes: Buffer; width: number; height: number }> {
  const { default: sharp } = await import("sharp"); // lazy: keep sharp out of unrelated requests
  const pipeline = WEBP_PIPELINE;
  const encode = (width: number, quality: number) =>
    sharp(input).rotate().resize({ width, withoutEnlargement: true }).webp({ quality }).toBuffer({ resolveWithObject: true });
  let quality = pipeline.startQuality;
  let width = pipeline.maxWidth;
  let out;
  try {
    out = await encode(width, quality);
  } catch {
    throw new Error("The file could not be decoded as an image");
  }
  let iterations = 1;
  while (out.data.length > pipeline.targetBytes) {
    if (quality > pipeline.qualityFloor + 2) quality = Math.max(pipeline.qualityFloor, quality - pipeline.qualityStep);
    else {
      width = Math.max(pipeline.minWidth, Math.round(out.info.width * pipeline.shrink));
      quality = pipeline.restartQuality;
    }
    out = await encode(width, quality);
    iterations += 1;
    if (iterations > pipeline.maxIterations) throw new Error("Could not compress this image under 2 MB — try a smaller source.");
  }
  return { bytes: out.data, width: out.info.width, height: out.info.height };
}
