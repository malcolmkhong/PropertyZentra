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
import { errorMessage } from "@/lib/core/api-client";
import { WEBP_PIPELINE, formatBytes } from "@/lib/media/media-rules";
import { cn } from "@/lib/core/utils";
import { convertToWebp, webpFile } from "@/lib/media/webp-client";

/** Current step of the convert-and-upload pipeline, shown as a progress bar (null = idle). */
type ProgressStage = { percent: number; label: string } | null;

type ConversionResult = {
  sourceBytes: number;
  outputBytes: number;
  width: number;
  height: number;
  iterations: number;
};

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
  const [stage, setStage] = useState<ProgressStage>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [conversion, setConversion] = useState<ConversionResult | null>(null);

  const isPrimary = kind === "primary";
  const running = busy || stage !== null;

  const processFile = useCallback(
    async (file: File) => {
      if (running) return;
      setBusy(true);
      setConversion(null);
      try {
        // 1–4. validate, decode, convert and shrink until under the 2 MB server limit
        const { blob, width, height, iterations } = await convertToWebp(file, {
          onProgress: (percent, label) => setStage({ percent, label }),
        });

        // 5. upload the WebP to the server
        setStage({ percent: 90, label: "Uploading WebP…" });
        const uploadForm = new FormData();
        uploadForm.append("file", webpFile(blob, `hero-${kind}`));
        uploadForm.append("kind", kind);
        const res = await fetch("/api/admin/uploads/hero", { method: "POST", body: uploadForm });
        const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!res.ok || !data.url) throw new Error(data.error ?? `Upload failed (${res.status})`);

        const savings = file.size > 0 ? Math.max(0, Math.round((1 - blob.size / file.size) * 100)) : 0;
        setConversion({ sourceBytes: file.size, outputBytes: blob.size, width, height, iterations });
        onChange(data.url);
        setStage({ percent: 100, label: "Complete" });
        toast.success(
          `${title} converted — ${formatBytes(file.size)} ${file.type.replace("image/", "").toUpperCase()} → ${formatBytes(blob.size)} WebP${savings > 0 ? ` (${savings}% smaller)` : ""}. Save changes to publish.`,
        );
      } catch (e) {
        toast.error(errorMessage(e, "Image processing failed"));
        setStage(null);
      } finally {
        setBusy(false);
        // let the 100% frame paint briefly, then clear the pipeline UI
        window.setTimeout(() => setStage(null), 900);
      }
    },
    [kind, onChange, running, title],
  );

  return (
    <div className="rounded-lg border bg-card">
      {/* header — identifies which hero slot this card controls */}
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <Badge className={isPrimary ? "bg-bronze text-white" : "bg-charcoal text-white"}>
          {isPrimary ? "Homepage hero" : "Secondary hero"}
        </Badge>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <MapPin className="h-3 w-3" /> {slot}
          </p>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">{isPrimary ? "heroImage" : "heroImageSecondary"}</p>
      </div>

      <div className="p-4">
        <input
          ref={inputRef}
          type="file"
          accept={WEBP_PIPELINE.acceptedMimes.join(",")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // allow re-selecting the same file
            if (file) void processFile(file);
          }}
          data-testid={`hero-input-${kind}`}
          className="sr-only"
        />

        {value ? (
          /* ---------------- preview state ---------------- */
          <div className="grid gap-3">
            <div className="relative overflow-hidden rounded-md border">
              <img src={value} alt={`${title} preview`} className="h-40 w-full object-cover" />
              <span className="absolute left-2 top-2 rounded bg-charcoal/85 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                {isPrimary ? "Homepage hero image" : "Secondary hero image"}
              </span>
              <span className="absolute right-2 top-2 rounded bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">WebP</span>
            </div>
            <p className="truncate font-mono text-[11px] text-muted-foreground" title={value}>
              {value}
            </p>
            {conversion && (
              <p className="text-[11px] text-emerald-800">
                <CheckCircle2 className="mr-1 inline h-3 w-3" />
                Converted {formatBytes(conversion.sourceBytes)} → {formatBytes(conversion.outputBytes)} · {conversion.width}×{conversion.height}px · {conversion.iterations} pass(es)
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
                  setConversion(null);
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
            <span className="text-[11px] text-muted-foreground">{WEBP_PIPELINE.acceptedLabel} are converted to WebP automatically</span>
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
              <span className="font-mono tabular-nums text-muted-foreground">{stage.percent}%</span>
            </div>
            <Progress value={stage.percent} className="h-1.5" />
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
