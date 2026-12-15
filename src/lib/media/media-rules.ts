/**
 * Image upload rules shared by the browser converter (src/lib/media/webp-client.ts) and the server
 * (src/lib/media/media.ts, the upload routes, the AI media_upload tool). No Node or DB imports, so client
 * components can import it too — change a limit here and both sides follow.
 */

/** Public app URL prefix for R2-backed media delivered by /api/media/[fileName]. */
export const MEDIA_URL_PREFIX = "/api/media/";

/** Legacy/static uploads stored in the repository public/uploads directory. */
export const LEGACY_UPLOAD_URL_PREFIX = "/uploads/";

/** Static repository images under public/images. */
export const STATIC_IMAGE_URL_PREFIX = "/images/";

export function isManagedImagePath(value: string): boolean {
  return value.startsWith(MEDIA_URL_PREFIX) || value.startsWith(LEGACY_UPLOAD_URL_PREFIX) || value.startsWith(STATIC_IMAGE_URL_PREFIX);
}

/** 2 MB — the most the server stores per image (after WebP conversion). */
export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024;

/** Most photos POST /api/agent/uploads accepts in one request; the photo picker sends batches of this size. */
export const UPLOAD_FILES_PER_REQUEST = 6;

/** Most photos one listing can have. */
export const LISTING_PHOTOS_MAX = 12;

/**
 * WebP conversion pipeline (browser canvas and server sharp run the same steps): encode at
 * `startQuality`, then lower the quality by `qualityStep` down to `qualityFloor`; at the floor shrink
 * the width by `shrink` (not below `minWidth`) and restart at `restartQuality`; give up after
 * `maxIterations` passes. Qualities are 0–100 (sharp's scale; the browser divides by 100).
 * BMP is not accepted: the server (sharp) cannot decode it, so both sides refuse it.
 */
export const WEBP_PIPELINE = {
  acceptedMimes: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"],
  acceptedLabel: "PNG, JPG, WebP, GIF, AVIF",
  /** hard stop before decoding — absurdly large sources are refused */
  maxInputBytes: 25 * 1024 * 1024,
  /** compression target, safely under UPLOAD_MAX_BYTES */
  targetBytes: 1.9 * 1024 * 1024,
  maxWidth: 1920,
  startQuality: 82,
  qualityStep: 13,
  qualityFloor: 30,
  restartQuality: 72,
  shrink: 0.85,
  minWidth: 320,
  maxIterations: 12,
};

/** "512 B", "340 KB", "1.84 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
