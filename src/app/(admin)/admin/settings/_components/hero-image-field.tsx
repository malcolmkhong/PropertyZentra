"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  MapPin,
  RefreshCw,
  Trash2,
  TriangleAlert,
  UploadCloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Conversion pipeline constants — mirrored by the server-side validator
// ---------------------------------------------------------------------------

const ACCEPTED_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/avif"];
const ACCEPTED_LABEL = "PNG, JPG, WebP, GIF, BMP, AVIF";
const MAX_INPUT_BYTES = 25 * 1024 * 1024; // hard stop before decode — absurdly large sources are rejected
const TARGET_BYTES = 1.9 * 1024 * 1024; // compress target, safely under the 2 MB server limit
const MAX_WIDTH = 1920;

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

type Stage = { pct: number; label: string } | null;

type ConversionMeta = {
  sourceBytes: number;
  sourceType: string;
  outBytes: number;
  width: number;
  height: number;
  iterations: number;
};

/**
 * Draw the decoded image onto a canvas and encode as WebP.
 * Resolves with null when the browser refuses the WebP encoder.
 */
function encodeOnce(bitmap: ImageBitmap, width: number, height: number, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return resolve(null);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    canvas.toBlob((blob) => resolve(blob && blob.type === "image/webp" ? blob : null), "image/webp", quality);
  });
}

export function HeroImageField({
  kind,
  title,
  slot,
  dimensions,
  value,
  onChange,
}: {
  kind: "primary" | "secondary";
  /** card title, e.g. "Homepage hero image" */
  title: string;
  /** where the image is rendered on the public site */
  slot: string;
  /** recommended pixel dimensions shown on the ghost, e.g. "1920 × 1080 px (16:9)" */
  dimensions: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [meta, setMeta] = useState<ConversionMeta | null>(null);

  const running = busy || stage !== null;

  const processFile = useCallback(
    async (file: File) => {
      if (running) return;
      setBusy(true);
      setMeta(null);
      try {
        // 1. validate input
        setStage({ pct: 6, label: "Validating file…" });
        if (!ACCEPTED_MIMES.includes(file.type)) {
          throw new Error(`Unsupported format (${file.type || "unknown"}). Accepted: ${ACCEPTED_LABEL}.`);
        }
        if (file.size > MAX_INPUT_BYTES) {
          throw new Error(`Source image is ${formatBytes(file.size)} — larger than the ${formatBytes(MAX_INPUT_BYTES)} input limit.`);
        }
        if (file.size === 0) throw new Error("The selected file is empty.");

        // 2. decode
        setStage({ pct: 22, label: "Decoding image…" });
        const bitmap = await createImageBitmap(file);

        // 3. first encode — downscale oversized widths, keep aspect ratio
        setStage({ pct: 38, label: "Converting to WebP…" });
        let width = bitmap.width;
        let height = bitmap.height;
        if (width > MAX_WIDTH) {
          const ratio = MAX_WIDTH / width;
          width = MAX_WIDTH;
          height = Math.max(1, Math.round(height * ratio));
        }
        let quality = 0.82;
        let blob = await encodeOnce(bitmap, width, height, quality);
        if (!blob) {
          throw new Error("This browser cannot encode WebP images — please upload with Chrome, Edge or Firefox.");
        }

        // 4. iterative optimisation until under the 2 MB server limit
        let iterations = 1;
        while (blob.size > TARGET_BYTES) {
          setStage({ pct: Math.min(84, 50 + iterations * 6), label: `Optimising size… pass ${iterations}` });
          if (quality > 0.32) {
            quality = Math.max(0.3, quality - 0.13);
          } else {
            // quality floor reached — shrink dimensions and restart the quality ladder
            width = Math.max(320, Math.round(width * 0.85));
            height = Math.max(120, Math.round(height * 0.85));
            quality = 0.72;
          }
          const next = await encodeOnce(bitmap, width, height, quality);
          if (!next) break;
          blob = next;
          iterations += 1;
          if (iterations > 12) throw new Error("Could not compress this image under 2 MB — try a smaller source.");
        }
        bitmap.close?.();

        // 5. upload the WebP to the server
        setStage({ pct: 90, label: "Uploading WebP…" });
        const form = new FormData();
        form.append("file", new File([blob], `hero-${kind}.webp`, { type: "image/webp" }));
        form.append("kind", kind);
        const res = await fetch("/api/admin/uploads/hero", { method: "POST", body: form });
        const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!res.ok || !data.url) throw new Error(data.error ?? `Upload failed (${res.status})`);

        const savings = file.size > 0 ? Math.max(0, Math.round((1 - blob.size / file.size) * 100)) : 0;
        setMeta({ sourceBytes: file.size, sourceType: file.type, outBytes: blob.size, width, height, iterations });
        onChange(data.url);
        setStage({ pct: 100, label: "Complete" });
        toast.success(
          `${title} converted — ${formatBytes(file.size)} ${file.type.replace("image/", "").toUpperCase()} → ${formatBytes(blob.size)} WebP${savings > 0 ? ` (${savings}% smaller)` : ""}. Save changes to publish.`,
        );
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Image processing failed");
        setStage(null);
      } finally {
        setBusy(false);
        // let the 100% frame paint briefly, then clear the pipeline UI
        window.setTimeout(() => setStage(null), 900);
      }
    },
    [kind, onChange, running, title],
  );

  const inputProps = {
    ref: inputRef,
    type: "file",
    accept: ACCEPTED_MIMES.join(","),
    className: "hidden",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = ""; // allow re-selecting the same file
      if (file) void processFile(file);
    },
  };

  return (
    <div className="rounded-lg border bg-card">
      {/* header — identifies which hero slot this card controls */}
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <Badge className={cn(kind === "primary" ? "bg-bronze text-white" : "bg-charcoal text-white")}>
          {kind === "primary" ? "Homepage hero" : "Secondary hero"}
        </Badge>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <MapPin className="h-3 w-3" /> {slot}
          </p>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">{kind === "primary" ? "heroImage" : "heroImageSecondary"}</p>
      </div>

      <div className="p-4">
        <input {...inputProps} data-testid={`hero-input-${kind}`} className="sr-only" />

        {value ? (
          /* ---------------- preview state ---------------- */
          <div className="grid gap-3">
            <div className="relative overflow-hidden rounded-md border">
              <img src={value} alt={`${title} preview`} className="h-40 w-full object-cover" />
              <span className="absolute left-2 top-2 rounded bg-charcoal/85 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                {kind === "primary" ? "Homepage hero image" : "Secondary hero image"}
              </span>
              <span className="absolute right-2 top-2 rounded bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">WebP</span>
            </div>
            <p className="truncate font-mono text-[11px] text-muted-foreground" title={value}>
              {value}
            </p>
            {meta && (
              <p className="text-[11px] text-emerald-800">
                <CheckCircle2 className="mr-1 inline h-3 w-3" />
                Converted {formatBytes(meta.sourceBytes)} → {formatBytes(meta.outBytes)} · {meta.width}×{meta.height}px · {meta.iterations} pass(es)
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={running}>
                {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Replace
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-destructive hover:bg-destructive/5 hover:text-destructive"
                onClick={() => {
                  if (running) return;
                  setMeta(null);
                  onChange("");
                }}
                disabled={running}
              >
                <Trash2 className="h-4 w-4" /> Remove
              </Button>
            </div>
          </div>
        ) : (
          /* ---------------- ghost (empty) state ---------------- */
          <button
            type="button"
            disabled={running}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              if (!running) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void processFile(file);
            }}
            className={cn(
              "flex w-full flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-4 py-8 text-center transition-colors",
              dragging ? "border-bronze bg-bronze/5" : "border-border bg-muted/30 hover:border-bronze/50 hover:bg-bronze/5",
              running && "opacity-60",
            )}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
              {running ? <Loader2 className="h-5 w-5 animate-spin text-bronze" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
            </span>
            <span className="text-sm font-medium">
              {running ? "Processing…" : "Click to upload or drag & drop"}
            </span>
            <span className="text-[11px] text-muted-foreground">PNG / JPG / GIF / BMP / AVIF are converted to WebP automatically</span>
            {/* ghost spec indicators */}
            <span className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
              <Badge variant="outline" className="gap-1 font-normal text-[10px]">
                <UploadCloud className="h-3 w-3" /> Max file size 2 MB
              </Badge>
              <Badge variant="outline" className="font-normal text-[10px]">
                Recommended {dimensions}
              </Badge>
              <Badge variant="outline" className="gap-1 font-normal text-[10px]">
                Output format: WebP
              </Badge>
            </span>
          </button>
        )}

        {/* real-time compression / conversion progress */}
        {stage && (
          <div className="mt-3 grid gap-1.5 rounded-md border bg-muted/40 px-3 py-2.5" role="status" aria-live="polite">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-medium">
                <Loader2 className="h-3 w-3 animate-spin text-bronze" />
                {stage.label}
              </span>
              <span className="font-mono tabular-nums text-muted-foreground">{stage.pct}%</span>
            </div>
            <Progress value={stage.pct} className="h-1.5" />
          </div>
        )}

        <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
          <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />
          Images are compressed and converted to WebP in your browser before upload; the server rejects anything larger than 2 MB or not in WebP format. Save changes to publish.
        </p>
      </div>
    </div>
  );
}
