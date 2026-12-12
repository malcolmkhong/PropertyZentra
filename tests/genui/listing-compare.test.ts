/** listing-compare: presenter on real property_get compare output, view (the /compare table), and the pipeline route default → listing-compare. */
import { describe, expect, test } from "bun:test";
import { listingCompareSpec, type ListingCompareProps } from "@/components/genui/blocks/listing-compare/spec";
import { Skeleton, View } from "@/components/genui/blocks/listing-compare/view";
import { listingDetailSpec } from "@/components/genui/blocks/listing-detail/spec";
import { mediaGallerySpec } from "@/components/genui/blocks/media-gallery/spec";
import { dataTableSpec } from "@/components/genui/blocks/data-table/spec";
import { present as runPipeline, resolveView, specIndex } from "@/lib/genui/present";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, options: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  presentFixture<ListingCompareProps>(listingCompareSpec, { ...fixtureInput(name), ...over }, options);
const toolItems = () => (fixtureInput("property_get.compare").result?.data as { items: Record<string, unknown>[] }).items;

describe("listing-compare presenter", () => {
  test("property_get with ids → the listings in the tool's order with its own values", () => {
    const { items } = present("property_get.compare")!.props;
    const raw = toolItems();
    expect(items.map((item) => item.slug)).toEqual(raw.map((item) => item.slug as string));
    items.forEach((item, index) => {
      for (const key of ["priceValue", "psf", "bedrooms", "bathrooms", "carParks", "tenureCode", "furnish", "condition", "maintenanceFee", "facilities", "areaSlug", "projectSlug"] as const) expect(item[key]).toEqual(raw[index][key] as never);
      expect(item.builtUp).toBe(raw[index].builtUpSqft as number);
    });
  });
  test("a single listing or other data cannot be compared", () => {
    expect(present("property_get")).toBeNull();
    expect(present("property_get.compare", {}, { result: { summary: "", data: { kind: "property_compare", items: [toolItems()[0]] } } })).toBeNull();
  });
  test("skeleton columns follow the ids", () => {
    expect(listingCompareSpec.sources[0].skeleton!({ ids: ["a", "b", "c"] }, {})).toEqual({ expected: 3 });
  });
});

describe("pipeline: property_get's default declines a compare → listing-compare", () => {
  const specs = specIndex([dataTableSpec, mediaGallerySpec, listingDetailSpec, listingCompareSpec]);
  test("single listing → listing-detail; ids → listing-compare (skeleton id kept by the builder)", () => {
    const choice = resolveView("property_get", "USER", undefined, specs);
    expect(choice.kind === "component" && choice.spec.id).toBe("listing-detail");
    expect(runPipeline(fixtureInput("property_get"), choice, [], specs)?.spec.id).toBe("listing-detail");
    const compared = runPipeline(fixtureInput("property_get.compare"), choice, [], specs);
    expect(compared?.spec.id).toBe("listing-compare");
    expect(compared?.uiFallback).toBeUndefined();
  });
  test("a requested view still falls back to the default only, then the table", () => {
    const requested = resolveView("property_get", "USER", { component: "media-gallery" }, specs);
    expect(runPipeline(fixtureInput("property_get.compare"), requested, [], specs)?.spec.id).toBe("data-table");
  });
  test("with the full registry too", () => {
    const choice = resolveView("property_get", "USER", undefined);
    expect(runPipeline(fixtureInput("property_get.compare"), choice, [])?.spec.id).toBe("listing-compare");
  });
});

describe("listing-compare texts and view", () => {
  const props = present("property_get.compare")!.props;
  test("fallback in en / zh / ms lists every listing; replay within budget; merge dedupes", () => {
    for (const lang of ["en", "zh", "ms"] as const) for (const item of props.items) expect(listingCompareSpec.fallback(props, lang)).toContain(`/property/${item.slug}`);
    expect(listingCompareSpec.replay(props, null).length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(listingCompareSpec.merge!(props, props).items.length).toBe(props.items.length);
  });
  test("the /compare table: titles, best marks, collapsed rows, compare-page link", () => {
    const html = renderView(View, testBlock(listingCompareSpec, props));
    for (const item of props.items) expect(html).toContain(`/property/${item.slug}`);
    expect(html).toContain("Best");
    expect(html).toContain("Asking price");
    expect(html).not.toContain("Maintenance fee");
    expect(html).toContain("/compare?ids=");
    const wide = renderView(View, testBlock(listingCompareSpec, props), { expanded: true, lang: "ms" });
    expect(wide).toContain("Maintenance fee");
    expect(wide).toContain(`/areas/${props.items[0].areaSlug}`);
    expect(renderSkeleton(Skeleton, { expected: 2 })).toContain("animate-pulse");
  });
});
