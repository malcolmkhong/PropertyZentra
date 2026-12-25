/**
 * [INPUT]: depends on the shared R2 storage boundary and media-rules; handles admin hero, agent listing photos, and AI media uploads
 * [OUTPUT]: validates WebP uploads, stores media objects under R2 prefix `media/`, lists them, and returns /api/media URLs
 * [POS]: server-side media storage boundary; public/uploads remains only for static repository seed assets
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { deleteR2Object, getR2Object, listR2Objects, putR2Object, r2Configured, type R2Object } from "@/lib/storage/r2";
import { MEDIA_URL_PREFIX, UPLOAD_MAX_BYTES, WEBP_PIPELINE, formatBytes } from "./media-rules";
import { ServiceError, recordComponentStatus } from "@/lib/core/validation";

export { UPLOAD_MAX_BYTES, WEBP_PIPELINE, MEDIA_URL_PREFIX };

export const MEDIA_KEY_PREFIX = "media/";
export const MEDIA_CONTENT_TYPE = "image/webp";

/** A refused upload; message is safe to show, status is the HTTP status the routes answer with. */
export class UploadError extends ServiceError {
  constructor(message: string, status = 400, options: import("@/lib/core/validation").ServiceErrorOptions = {}) {
    super(message, status, { ...options, component: options.component ?? "storage:r2" });
  }
}

/**
 * WebP magic bytes: "RIFF" .... "WEBP" — guarantees nothing but a real WebP
 * ever lands in R2 media storage.
 */
export function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return riff === "RIFF" && webp === "WEBP";
}

const SAFE_FILE_NAME = /^[a-z0-9][a-z0-9-]*\.webp$/i;

export function isValidMediaFileName(fileName: string): boolean {
  return SAFE_FILE_NAME.test(fileName);
}

export function mediaObjectKey(fileName: string): string {
  if (!isValidMediaFileName(fileName)) throw new Error(`Unsafe upload file name "${fileName}"`);
  return `${MEDIA_KEY_PREFIX}${fileName}`;
}

export function mediaPublicUrl(fileName: string): string {
  if (!isValidMediaFileName(fileName)) throw new Error(`Unsafe upload file name "${fileName}"`);
  return `${MEDIA_URL_PREFIX}${fileName}`;
}

/**
 * The one place that stores an upload: checks it is not empty, at most 2 MB and a real WebP,
 * writes it to R2 under media/<fileName>, and returns its public app URL (/api/media/<fileName>).
 * Throws UploadError (503 storage unavailable, 400 empty, 413 too large, 415 not WebP).
 */
export async function saveWebpUpload(bytes: Uint8Array, fileName: string, label = "The image"): Promise<string> {
  if (!isValidMediaFileName(fileName)) throw new Error(`Unsafe upload file name "${fileName}"`);
  if (bytes.length === 0) throw new UploadError(`${label} is empty.`, 400);
  if (bytes.length > UPLOAD_MAX_BYTES) {
    throw new UploadError(`${label} exceeds the 2 MB limit after WebP conversion (${formatBytes(bytes.length)}). Try a smaller source image.`, 413);
  }
  if (!isWebp(bytes)) throw new UploadError(`${label} is not a valid WebP image — images are converted to WebP before upload.`, 415);
  if (!r2Configured()) {
    throw new UploadError("Cloudflare R2 media storage is not configured", 503, { stage: "storage", code: "STORAGE_NOT_CONFIGURED", stageStatus: "disabled" });
  }
  try {
    await putR2Object({
      key: mediaObjectKey(fileName),
      body: bytes,
      contentType: MEDIA_CONTENT_TYPE,
      cacheControl: "public, max-age=31536000, immutable",
      serverSideEncryption: "AES256",
    });
  } catch (e) {
    await recordComponentStatus({ id: "storage:r2", area: "Storage", label: "Cloudflare R2 storage", stage: "storage", status: "failing", code: "STORAGE_WRITE_FAILED", message: e instanceof Error ? e.message.slice(0, 300) : "R2 upload failed." });
    throw new UploadError("Cloudflare R2 media upload failed. Please try again.", 502, { stage: "storage", code: "STORAGE_WRITE_FAILED" });
  }
  void recordComponentStatus({ id: "storage:r2", area: "Storage", label: "Cloudflare R2 storage", stage: "storage", status: "ok", message: "Last upload stored in R2." });
  return mediaPublicUrl(fileName);
}

export type MediaObject = {
  name: string;
  url: string;
  size: number;
  lastModified: string | null;
};

export async function listMediaObjects(limit = 30): Promise<{ items: MediaObject[]; total: number }> {
  const objects = await listR2Objects(MEDIA_KEY_PREFIX);
  const all = objects
    .map((object): MediaObject | null => {
      const name = object.key.slice(MEDIA_KEY_PREFIX.length);
      if (!isValidMediaFileName(name)) return null;
      return { name, url: mediaPublicUrl(name), size: object.size, lastModified: object.lastModified };
    })
    .filter((item): item is MediaObject => item !== null);
  return { items: all.slice(0, limit), total: all.length };
}

export async function readMediaObject(fileName: string): Promise<R2Object | null> {
  if (!isValidMediaFileName(fileName)) return null;
  return getR2Object(mediaObjectKey(fileName));
}

export async function deleteMediaObject(fileName: string): Promise<void> {
  await deleteR2Object(mediaObjectKey(fileName));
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
