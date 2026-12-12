/** listing-detail: presenter on real property_get output, declines a compare, texts, view, default for property_get. */
import { describe, expect, test } from "bun:test";
import { listingDetailSpec, type ListingDetailProps } from "@/components/genui/blocks/listing-detail/spec";
import { Skeleton, View } from "@/components/genui/blocks/listing-detail/view";
import { mediaGallerySpec } from "@/components/genui/blocks/media-gallery/spec";
import { defaultComponentForTool } from "@/lib/genui/registry";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, options: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  presentFixture<ListingDetailProps>(listingDetailSpec, { ...fixtureInput(name), ...over }, options);
const toolItem = () => (fixtureInput("property_get").result?.data as { item: Record<string, unknown> }).item;

describe("listing-detail presenter", () => {
  test("property_get → the listing with the tool's own values", () => {
    const { item } = present("property_get")!.props;
    const raw = toolItem();
    for (const key of ["id", "slug", "title", "price", "priceValue", "psf", "bedrooms", "bathrooms", "carParks", "tenure", "furnish", "condition", "maintenanceFee", "floor", "totalFloors", "areaSlug", "projectSlug", "posted", "agent", "facilities"] as const) {
      expect(item[key]).toEqual(raw[key] as never);
    }
    expect(item.builtUp).toBe(raw.builtUpSqft as number);
    expect(item.images).toEqual(raw.images as string[]);
  });

  test("a compare result, other data and unsafe photo urls", () => {
    expect(present("property_get.compare")).toBeNull();
    expect(present("property_get", {}, { result: { summary: "x", data: "oops" } })).toBeNull();
    const item = { ...toolItem(), images: ["/uploads/a.jpg", "javascript:alert(1)", "http://x/y.jpg", "https://cdn.example.com/b.jpg"] };
    expect(present("property_get", {}, { result: { summary: "", data: { kind: "property_detail", item } } })!.props.item.images).toEqual(["/uploads/a.jpg", "https://cdn.example.com/b.jpg"]);
  });

  test("options: a title only", () => {
    expect(present("property_get", { title: "Your pick" })!.props.title).toBe("Your pick");
    expect(listingDetailSpec.options!.safeParse({ highlight: ["x"] }).success).toBe(false);
  });

  test("the default component of property_get (the gallery only on request)", () => {
    for (const role of ["ADMIN", "AGENT", "USER"] as const) expect(defaultComponentForTool("property_get", role)?.id).toBe("listing-detail");
    expect(mediaGallerySpec.sources.find((source) => source.tool === "property_get")?.default).toBeUndefined();
  });
});

describe("listing-detail texts", () => {
  const props = present("property_get")!.props;
  test("fallback in en / zh / ms names the listing, price and link", () => {
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = listingDetailSpec.fallback(props, lang);
      expect(text).toContain(props.item.price);
      expect(text).toContain(`/property/${props.item.slug}`);
    }
    expect(listingDetailSpec.fallback(props, "zh")).toContain("卧");
  });
  test("replay stays within the history budget", () => {
    expect(listingDetailSpec.replay(props, null).length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
  });
});

describe("listing-detail view", () => {
  const props = present("property_get")!.props;
  test("card, photos, key facts with area / project links, facilities", () => {
    const html = renderView(View, testBlock(listingDetailSpec, props));
    expect(html).toContain(`/property/${props.item.slug}`);
    expect(html).toContain(`/areas/${props.item.areaSlug}`);
    expect(html).toContain(`/projects/${props.item.projectSlug}`);
    expect(html).toContain(props.item.images[1]);
    expect(html).toContain("Fully Furnished");
    expect(html).toContain("29 of 38");
    expect(html).toContain(props.item.facilities![0]);
    expect(html).toContain("Book a viewing");
  });
  test("agents and read-only replies get no booking button; zh and Expand render", () => {
    expect(renderView(View, testBlock(listingDetailSpec, props), { role: "AGENT" })).not.toContain("Book a viewing");
    expect(renderView(View, testBlock(listingDetailSpec, props), { readOnly: true })).not.toContain("Book a viewing");
    expect(renderView(View, testBlock(listingDetailSpec, props), { lang: "zh", expanded: true })).toContain("主要信息");
  });
  test("skeleton", () => {
    expect(renderSkeleton(Skeleton, { expected: 1 })).toContain("animate-pulse");
  });
});
