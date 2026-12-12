/**
 * Browser-side image → WebP converter used before every upload (listing photos, settings hero
 * images). Runs the pipeline from media-rules.ts with a canvas — the server (media.ts) runs the same
 * steps with sharp and refuses anything that is not WebP or over 2 MB.
 */
import { WEBP_PIPELINE, formatBytes } from "./media-rules";

export type WebpConversion = { blob: Blob; width: number; height: number; iterations: number };

export type WebpOptions = {
  /** Largest output width in px (default WEBP_PIPELINE.maxWidth). */
  maxWidth?: number;
  /** Largest output width AND height in px, e.g. 1600 for listing photos (applied with maxWidth). */
  maxSide?: number;
  /** Progress callback: rough percent 0–100 of the conversion and a short label. */
  onProgress?: (percent: number, label: string) => void;
};

/** Encode the bitmap at the given size and quality (0–1); null when the browser cannot encode WebP. */
function encodeWebp(bitmap: ImageBitmap, width: number, height: number, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context2d = canvas.getContext("2d");
    if (!context2d) return resolve(null);
    context2d.imageSmoothingEnabled = true;
    context2d.imageSmoothingQuality = "high";
    context2d.drawImage(bitmap, 0, 0, width, height);
    canvas.toBlob((blob) => resolve(blob && blob.type === "image/webp" ? blob : null), "image/webp", quality);
  });
}

/** Output size: fit inside maxWidth (and maxSide × maxSide when given), keep the aspect ratio, never enlarge. */
function fittedSize(width: number, height: number, maxWidth: number, maxSide?: number) {
  const scale = Math.min(1, maxWidth / width, maxSide ? maxSide / Math.max(width, height) : 1);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Check the file (type, empty, input size), decode it and encode WebP; while the result is over the
 * target size lower the quality, then shrink. Throws an Error with a message safe to show the user.
 */
export async function convertToWebp(file: File, options: WebpOptions = {}): Promise<WebpConversion> {
  const pipeline = WEBP_PIPELINE;
  const report = options.onProgress ?? (() => {});
  const name = file.name ? `"${file.name}"` : "The image";

  report(6, "Validating file…");
  if (!pipeline.acceptedMimes.includes(file.type)) {
    throw new Error(`${name} has an unsupported format (${file.type || "unknown"}). Accepted: ${pipeline.acceptedLabel}.`);
  }
  if (file.size === 0) throw new Error(`${name} is empty.`);
  if (file.size > pipeline.maxInputBytes) {
    throw new Error(`${name} is ${formatBytes(file.size)} — larger than the ${formatBytes(pipeline.maxInputBytes)} input limit.`);
  }

  report(22, "Decoding image…");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`${name} could not be read as an image.`);
  }

  try {
    report(38, "Converting to WebP…");
    let { width, height } = fittedSize(bitmap.width, bitmap.height, options.maxWidth ?? pipeline.maxWidth, options.maxSide);
    let quality = pipeline.startQuality;
    let blob = await encodeWebp(bitmap, width, height, quality / 100);
    if (!blob) throw new Error("This browser cannot encode WebP images — please upload with Chrome, Edge or Firefox.");

    let iterations = 1;
    while (blob.size > pipeline.targetBytes) {
      report(Math.min(84, 50 + iterations * 6), `Optimising size… pass ${iterations}`);
      if (quality > pipeline.qualityFloor + 2) {
        quality = Math.max(pipeline.qualityFloor, quality - pipeline.qualityStep);
      } else {
        // quality floor reached — shrink and restart the quality ladder
        const shrunkWidth = Math.max(pipeline.minWidth, Math.round(width * pipeline.shrink));
        height = Math.max(1, Math.round((height * shrunkWidth) / width));
        width = shrunkWidth;
        quality = pipeline.restartQuality;
      }
      const smaller = await encodeWebp(bitmap, width, height, quality / 100);
      if (!smaller) throw new Error("This browser cannot encode WebP images — please upload with Chrome, Edge or Firefox.");
      blob = smaller;
      iterations += 1;
      if (iterations > pipeline.maxIterations) throw new Error(`Could not compress ${name} under 2 MB — try a smaller source.`);
    }
    return { blob, width, height, iterations };
  } finally {
    bitmap.close();
  }
}

/** The converted blob as an upload-ready File named "<original name>.webp". */
export function webpFile(blob: Blob, originalName: string): File {
  const base = originalName.replace(/\.[^.]+$/, "") || "image";
  return new File([blob], `${base}.webp`, { type: "image/webp" });
}
