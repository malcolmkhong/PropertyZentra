"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Building2, ChevronLeft, ChevronRight, Expand } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/core/utils";

/**
 * Image gallery island: main image + thumbnails + dialog lightbox with
 * keyboard navigation. Falls back to a gradient placeholder when the listing
 * has no photos.
 */
export function PropertyGallery({ images, title }: { images: string[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const count = images.length;
  const hasImages = count > 0;

  const go = useCallback(
    (dir: 1 | -1) => setIndex((i) => (hasImages ? (i + dir + count) % count : 0)),
    [hasImages, count]
  );

  // Keyboard navigation while the lightbox is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, go]);

  if (!hasImages) {
    return (
      <div
        aria-label={`${title} — no photos available`}
        className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-3 rounded-lg border bg-gradient-to-br from-charcoal-light via-charcoal to-bronze-dark"
      >
        <Building2 className="h-10 w-10 text-white/40" aria-hidden />
        <p className="text-sm text-white/60">Photos coming soon</p>
      </div>
    );
  }

  const safeIndex = Math.min(index, count - 1);

  return (
    <div className="space-y-3">
      <div className="group relative aspect-[16/10] w-full overflow-hidden rounded-lg border bg-muted">
        <Image
          src={images[safeIndex]}
          alt={`${title} — photo ${safeIndex + 1} of ${count}`}
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 66vw"
          className="cursor-zoom-in object-cover"
          onClick={() => setOpen(true)}
        />

        {/* Lightbox trigger (visible affordance for a11y/keyboard) */}
        <Button
          size="sm"
          variant="secondary"
          className="absolute bottom-3 right-3 h-8 gap-1.5 bg-white/90 text-foreground shadow-sm backdrop-blur hover:bg-white"
          onClick={() => setOpen(true)}
        >
          <Expand className="h-3.5 w-3.5" aria-hidden />
          Expand
        </Button>

        {count > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => go(-1)}
              className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => go(1)}
              className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span className="absolute bottom-3 left-3 rounded-md bg-charcoal/85 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
              {safeIndex + 1} / {count}
            </span>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="scrollbar-thin flex gap-2 overflow-x-auto pb-1" role="listbox" aria-label="Photo thumbnails">
          {images.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              role="option"
              aria-selected={i === safeIndex}
              aria-label={`Photo ${i + 1}`}
              onClick={() => setIndex(i)}
              className={cn(
                "relative h-16 w-24 shrink-0 overflow-hidden rounded-md border bg-muted transition-opacity",
                i === safeIndex ? "border-bronze opacity-100 ring-1 ring-bronze" : "opacity-70 hover:opacity-100"
              )}
            >
              <Image src={src} alt="" fill sizes="96px" className="object-cover" />
            </button>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-5xl border-none bg-black/90 p-2 sm:p-3"
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">{title} — photo {safeIndex + 1} of {count}</DialogTitle>
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-md bg-black/20">
            <Image
              src={images[safeIndex]}
              alt={`${title} — enlarged photo ${safeIndex + 1} of ${count}`}
              fill
              sizes="(max-width: 1024px) 100vw, 900px"
              className="object-contain"
            />
            {count > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() => go(-1)}
                  className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow transition-colors hover:bg-white"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => go(1)}
                  className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow transition-colors hover:bg-white"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <span className="absolute bottom-3 right-3 rounded-md bg-charcoal/85 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
                  {safeIndex + 1} / {count}
                </span>
              </>
            )}
          </div>
          <p className="pt-1 text-center text-xs text-white/60">
            Use the arrow keys to browse photos
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
