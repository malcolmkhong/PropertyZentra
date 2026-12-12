/** media-gallery: presenters on real executor output, URL safety, texts, views. */
import { describe, expect, test } from "bun:test";
import { mediaGallerySpec, type MediaGalleryProps } from "@/components/genui/blocks/media-gallery/spec";
import { Skeleton, View } from "@/components/genui/blocks/media-gallery/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, over: Record<string, unknown> = {}, options: Record<string, unknown> = {}) =>
  presentFixture<MediaGalleryProps>(mediaGallerySpec, { ...fixtureInput(name), ...over }, options);

describe("media-gallery presenters", () => {
  test("a listing's photos (property_get) are the tool's images, with its page link", () => {
    const input = fixtureInput("property_get");
    const out = present("property_get")!;
    expect(out.props.images).toEqual(input.result!.images!);
    expect(out.props.link).toBe(input.result!.link!);
  });

  test("uploaded media (media_list, admin)", () => {
    const out = present("media_list")!;
    expect(out.props.images).toEqual(fixtureInput("media_list").result!.images!);
    expect(mediaGallerySpec.sources.find((source) => source.tool === "media_list")?.roles).toEqual(["ADMIN"]);
  });

  test("no photos → cannot show (a comparison falls back to its table)", () => {
    expect(present("property_get.compare")).toBeNull();
  });

  test("only site paths and https URLs pass; the rest is left out", () => {
    const images = [
      { url: "javascript:alert(1)", alt: "x" },
      { url: "data:image/png;base64,AAAA", alt: "x" },
      { url: "//evil.example/a.jpg", alt: "x" },
      { url: "http://plain.example/a.jpg", alt: "x" },
      { url: "https://cdn.example/a.jpg", alt: "ok" },
      { url: "/uploads/b.webp", alt: "ok" },
    ];
    const out = present("property_get", { result: { summary: "", images } })!;
    expect(out.props.images.map((image) => image.url)).toEqual(["https://cdn.example/a.jpg", "/uploads/b.webp"]);
  });

  test("title option and skeleton", () => {
    expect(present("property_get", {}, { title: "Unit photos" })!.props.title).toBe("Unit photos");
    expect(mediaGallerySpec.options!.safeParse({ title: "x".repeat(61) }).success).toBe(false);
    expect(mediaGallerySpec.sources[0].skeleton!({}, {})).toEqual({ expected: 3 });
  });
});

describe("media-gallery texts", () => {
  const props = present("property_get")!.props;

  test("fallback in en / zh / ms lists every photo URL", () => {
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = mediaGallerySpec.fallback(props, lang);
      for (const image of props.images) expect(text).toContain(image.url);
    }
    expect(mediaGallerySpec.fallback(props, "zh")).toStartWith(`${props.images.length} 张照片`);
  });

  test("replay within budget; merge keeps each photo once", () => {
    expect(mediaGallerySpec.replay(props, null).length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    const merged = mediaGallerySpec.merge!(props, present("media_list")!.props);
    expect(merged.images.length).toBe(new Set([...props.images, ...present("media_list")!.props.images].map((image) => image.url)).size);
  });
});

describe("media-gallery view", () => {
  const props = present("property_get")!.props;

  test("thumbnails open the full photo", () => {
    const html = renderView(View, testBlock(mediaGallerySpec, props));
    for (const image of props.images) expect(html).toContain(`href="${image.url}"`);
    expect(html).toContain("h-28");
  });

  test("an old reply keeps its plain strip of at most 3 photos", () => {
    const many = { images: [...props.images, ...props.images].map((image, index) => ({ ...image, url: `${image.url}?${index}` })) };
    const html = renderView(View, testBlock(mediaGallerySpec, many, { legacy: true }));
    expect(html.match(/<img /g)?.length).toBe(3);
    expect(html).toContain('class="flex flex-wrap gap-2"');
    expect(html).not.toContain("<a ");
  });

  test("Expand shows every photo; more than 6 shows +n", () => {
    const twelve = { images: Array.from({ length: 8 }, (_, index) => ({ url: `/uploads/p${index}.webp`, alt: `p${index}` })) };
    expect(renderView(View, testBlock(mediaGallerySpec, twelve), { expanded: true }).match(/<img /g)?.length).toBe(8);
    expect(renderView(View, testBlock(mediaGallerySpec, twelve))).toContain("+2 more");
    expect(renderSkeleton(Skeleton, { expected: 6 })).toContain("animate-pulse");
  });
});
