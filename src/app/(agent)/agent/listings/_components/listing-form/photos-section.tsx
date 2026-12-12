"use client";

/** Listing form — photos section with in-browser WebP conversion and upload. */
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { ImagePlus, Loader2, X, Info } from "lucide-react";
import { errorMessage } from "@/lib/core/api-client";
import { LISTING_PHOTOS_MAX, UPLOAD_FILES_PER_REQUEST, WEBP_PIPELINE } from "@/lib/media/media-rules";
import { cn } from "@/lib/core/utils";
import { convertToWebp, webpFile } from "@/lib/media/webp-client";

/** Listing photos are resized to fit 1600 × 1600 px before the size optimisation. */
const LISTING_PHOTO_MAX_SIDE = 1600;

/**
 * Listing photos: converts each image to WebP in the browser (shared webp-client pipeline, 2 MB)
 * and uploads them to the agent upload API in batches of UPLOAD_FILES_PER_REQUEST.
 */
export function PhotosSection({ images, onChange, uploading, onUploadingChange }: {
  images: string[];
  onChange: (update: (images: string[]) => string[]) => void;
  uploading: boolean;
  onUploadingChange: (uploading: boolean) => void;
}) {
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const setUploading = onUploadingChange;

  /** Convert the picked files to WebP (skipping any that fail), then upload them in batches the server accepts. */
  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const freeSlots = LISTING_PHOTOS_MAX - images.length;
    if (freeSlots <= 0) {
      toast.error(`Up to ${LISTING_PHOTOS_MAX} photos per listing.`);
      return;
    }
    const picked = Array.from(files).slice(0, freeSlots);
    if (files.length > freeSlots) toast.info(`Only the first ${freeSlots} photo${freeSlots > 1 ? "s" : ""} were added (up to ${LISTING_PHOTOS_MAX} per listing).`);
    setUploading(true);
    setUploadProgress(5);
    let uploadedCount = 0;
    try {
      const converted: File[] = [];
      for (const [index, file] of picked.entries()) {
        try {
          const { blob } = await convertToWebp(file, { maxSide: LISTING_PHOTO_MAX_SIDE });
          converted.push(webpFile(blob, file.name));
        } catch (error) {
          toast.error(errorMessage(error, `"${file.name}" could not be converted.`));
        }
        setUploadProgress(Math.round(((index + 1) / picked.length) * 60));
      }

      for (let start = 0; start < converted.length; start += UPLOAD_FILES_PER_REQUEST) {
        const form = new FormData();
        for (const file of converted.slice(start, start + UPLOAD_FILES_PER_REQUEST)) form.append("file", file);
        const res = await fetch("/api/agent/uploads", { method: "POST", body: form });
        const data = (await res.json().catch(() => null)) as { urls?: string[]; error?: string } | null;
        if (!res.ok || !data?.urls) throw new Error(data?.error || "Upload failed.");
        const urls = data.urls;
        uploadedCount += urls.length;
        onChange((current) => [...current, ...urls].slice(0, LISTING_PHOTOS_MAX));
        setUploadProgress(60 + Math.round(((start + UPLOAD_FILES_PER_REQUEST) / converted.length) * 40));
      }
    } catch (error) {
      toast.error(errorMessage(error, "Upload failed."));
    } finally {
      if (uploadedCount > 0) toast.success(`${uploadedCount} photo${uploadedCount > 1 ? "s" : ""} uploaded`);
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <section className="rounded-lg border bg-card p-5" aria-labelledby="photos-h">
      <h3 id="photos-h" className="font-serif text-base font-semibold">Photos</h3>
      <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {WEBP_PIPELINE.acceptedLabel} images are compressed and converted to WebP automatically. Maximum 2 MB per image after compression, up to {LISTING_PHOTOS_MAX} photos.
      </p>
      <input
        ref={fileInputRef}
        type="file"
        accept={WEBP_PIPELINE.acceptedMimes.join(",")}
        multiple
        className="hidden"
        onChange={(event) => handleFiles(event.target.files)}
        aria-hidden="true"
      />
      <div className="mt-4 flex flex-wrap gap-3">
        {images.map((url) => (
          <div key={url} className="group relative h-24 w-32 overflow-hidden rounded-md border bg-muted">
            <img src={url} alt="Listing photo" className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onChange((current) => current.filter((existing) => existing !== url))}
              className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
              aria-label="Remove photo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {images.length < LISTING_PHOTOS_MAX && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className={cn(
              "flex h-24 w-32 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed bg-muted/40 text-xs text-muted-foreground transition-colors hover:border-bronze hover:text-bronze-dark",
              uploading && "opacity-60"
            )}
          >
            {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
            {uploading ? "Converting…" : "Add photos"}
          </button>
        )}
      </div>
      {uploading && <Progress value={uploadProgress} className="mt-3 h-1.5" aria-label="Upload progress" />}
    </section>
  );
}
