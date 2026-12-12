/**
 * media-gallery (GENUI-DESIGN.md §3.3): the photos a tool returned — one listing's photos
 * (property_get), uploaded media (media_list) or a just-saved upload (media_upload). Props come only
 * from the tool result's `images`; the legacy adapter feeds old replies' photos (≤ 3) through the
 * property_get presenter. Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

const MAX_IMAGES = 12;

/** Site paths ("/uploads/…") or https URLs only — never data:, javascript: or plain http. */
const imageUrl = z.string().max(500).refine((url) => /^\/(?!\/)/.test(url) || url.startsWith("https://"), "image url must be a site path or https");

const galleryImage = z.object({ url: imageUrl, alt: z.string().max(200) });
export type GalleryImage = z.infer<typeof galleryImage>;

const mediaGalleryProps = z.object({
  images: z.array(galleryImage).max(MAX_IMAGES),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** the page the photos belong to ("/property/<slug>") */
  link: z.string().optional(),
  /** skeleton while the tool runs */
  expected: z.number().int().positive().max(MAX_IMAGES).optional(),
});
export type MediaGalleryProps = z.infer<typeof mediaGalleryProps>;

const mediaGalleryOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type MediaGalleryOptions = z.infer<typeof mediaGalleryOptions>;

/** The result's photos that pass the URL rule (others are left out), first MAX_IMAGES. */
function presentImages(input: PresentInput, options: MediaGalleryOptions): PresentResult<MediaGalleryProps> {
  const images = (input.result?.images ?? []).flatMap((image) => {
    const parsed = galleryImage.safeParse({ url: image?.url, alt: (image?.alt ?? "").slice(0, 200) });
    return parsed.success ? [parsed.data] : [];
  }).slice(0, MAX_IMAGES);
  if (images.length === 0) return null; // nothing to show: the step's table (if any) or no block
  return {
    props: {
      images,
      ...(options.title ? { title: options.title } : {}),
      ...(input.result?.link ? { link: input.result.link } : {}),
    },
  };
}

export const MEDIA_GALLERY_TEXT: Record<ChatLanguage, { photos: string; more: string; open: string }> = {
  en: { photos: "{n} photo(s)", more: "+{n} more", open: "Open photo" },
  zh: { photos: "{n} 张照片", more: "还有 {n} 张", open: "打开照片" },
  ms: { photos: "{n} foto", more: "+{n} lagi", open: "Buka foto" },
};

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const mediaGallerySpec = defineComponent<MediaGalleryProps, MediaGalleryOptions>({
  id: "media-gallery",
  version: 1,
  title: { en: "Photos", zh: "照片", ms: "Foto" },
  whenToUse: "Photos a tool returned: one listing's photos (property_get), uploaded media (media_list) or a new upload (media_upload).",
  props: mediaGalleryProps,
  options: mediaGalleryOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    // property_get shows listing-detail by default (its photos are part of it); the gallery on request (`view`) and for old replies
    { tool: "property_get", skeleton: () => ({ expected: 3 }), present: presentImages },
    { tool: "media_list", default: true, roles: ["ADMIN"], skeleton: () => ({ expected: 6 }), present: presentImages },
    { tool: "media_upload", default: true, roles: ["ADMIN"], skeleton: () => ({ expected: 1 }), present: presentImages },
  ],
  actions: { open: { kind: "navigate" } },
  variants: {
    narrow: "one row of thumbnails that scrolls sideways (first 6, \"+n more\")",
    regular: "wrapped row of 112 px high thumbnails (first 6, \"+n more\")",
    wide: "every photo in a 3-column grid of larger tiles (Expand dialog)",
  },
  limits: { maxItems: MAX_IMAGES, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const head = `${props.title ? `${props.title}: ` : ""}${fillText(MEDIA_GALLERY_TEXT[lang].photos, { n: props.images.length })}`;
    return [head, ...props.images.map((image) => `- ${image.alt || image.url} (${image.url})`)].join("\n");
  },
  replay(props) {
    return clip(`${props.images.length} photo(s)${props.link ? ` of ${props.link}` : ""}: ${props.images.map((image) => image.alt || image.url).join(", ")}`, GENUI_LIMITS.replayMaxChars);
  },
  merge(current, incoming) {
    const seen = new Set(current.images.map((image) => image.url));
    return { ...current, images: [...current.images, ...incoming.images.filter((image) => !seen.has(image.url))].slice(0, MAX_IMAGES) };
  },
});
