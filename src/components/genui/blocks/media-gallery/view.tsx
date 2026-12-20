"use client";

/**
 * media-gallery view: the photo strip the dock always showed under a reply (112 px high
 * thumbnails), each opening the full photo. Narrow container: one row that scrolls sideways;
 * Expand: every photo in a 3-column grid. An old reply (legacy block) keeps exactly its old strip.
 */
import { fillText } from "@/lib/chat/chat-i18n";
import { cn } from "@/lib/core/utils";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { MEDIA_GALLERY_TEXT, type MediaGalleryProps } from "./spec";

/** Thumbnails before "+n more" outside the Expand view. */
const FIRST_PHOTOS = 6;

const THUMB_CLASS = "h-28 w-auto max-w-full rounded-lg border object-cover";

export function View({ block, props, lang, expanded }: BlockViewProps<MediaGalleryProps>) {
  const text = MEDIA_GALLERY_TEXT[lang];
  if (block.legacy) {
    return (
      <div className="flex flex-wrap gap-2">
        {props.images.slice(0, 3).map((image, index) => (
          <img key={`${image.url}-${index}`} src={image.url} alt={image.alt} className={THUMB_CLASS} loading="lazy" />
        ))}
      </div>
    );
  }

  if (expanded) {
    return (
      <section aria-label={props.title ?? fillText(text.photos, { n: props.images.length })} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {props.images.map((image, index) => (
          <a key={`${image.url}-${index}`} href={image.url} target="_blank" rel="noopener noreferrer" aria-label={`${text.open}: ${image.alt}`} className="block overflow-hidden rounded-lg border">
            <img src={image.url} alt={image.alt} className="aspect-[4/3] w-full object-cover" loading="lazy" />
          </a>
        ))}
      </section>
    );
  }

  const shown = props.images.slice(0, FIRST_PHOTOS);
  const more = props.images.length - shown.length;
  return (
    <section
      aria-label={props.title ?? fillText(text.photos, { n: props.images.length })}
      className={cn("@container flex w-full min-w-0 snap-x gap-2 overflow-x-auto pb-1 max-sm:pt-10 @[420px]:flex-wrap @[420px]:overflow-visible @[420px]:pb-0")}
    >
      {shown.map((image, index) => (
        <a
          key={`${image.url}-${index}`}
          href={image.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${text.open}: ${image.alt}`}
          className="shrink-0 snap-start rounded-lg focus-visible:outline-2 focus-visible:outline-bronze"
        >
          <img src={image.url} alt={image.alt} className={THUMB_CLASS} loading="lazy" />
        </a>
      ))}
      {more > 0 && (
        <span className="flex h-28 shrink-0 items-center rounded-lg border px-3 text-xs text-muted-foreground">
          {fillText(text.more, { n: more })}
        </span>
      )}
    </section>
  );
}

export function Skeleton({ props }: BlockSkeletonProps<MediaGalleryProps>) {
  const count = Math.min(props.expected ?? 3, 3);
  return (
    <div aria-busy className="flex gap-2 overflow-hidden">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="h-28 w-40 shrink-0 animate-pulse rounded-lg bg-muted" />
      ))}
    </div>
  );
}
