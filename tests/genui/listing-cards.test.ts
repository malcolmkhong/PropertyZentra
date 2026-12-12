/** listing-cards: presenters on real executor output, legacy item shape, options, merge, texts, views. */
import { describe, expect, test } from "bun:test";
import { listingCardsSpec, type ListingCardsProps } from "@/components/genui/blocks/listing-cards/spec";
import { Skeleton, View } from "@/components/genui/blocks/listing-cards/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, options: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  presentFixture<ListingCardsProps>(listingCardsSpec, { ...fixtureInput(name), ...over }, options);

/** Listing data as the tool wrote it (data.items), by slug. */
function toolItems(name: string): Map<string, Record<string, unknown>> {
  const items = (fixtureInput(name).result?.data as { items: Record<string, unknown>[] }).items;
  return new Map(items.map((item) => [String(item.slug), item]));
}

describe("listing-cards presenters", () => {
  for (const [name, variant] of [["property_search", "search"], ["saved_properties_list", "saved"], ["my_listings", "agent"]] as const) {
    test(`${name} → ${variant} cards with the tool's own values`, () => {
      const out = present(name)!;
      expect(out.props.variant).toBe(variant);
      expect(out.props.items.length).toBeGreaterThan(0);
      const source = toolItems(name);
      for (const item of out.props.items) {
        const raw = source.get(item.slug)!;
        expect(raw).toBeDefined();
        for (const key of ["title", "price", "priceValue", "psf", "bedrooms", "bathrooms", "status", "image", "views", "enquiries"] as const) {
          if (item[key] !== undefined) expect(item[key]).toEqual(raw[key] as never);
        }
        expect(item.builtUp).toEqual(raw.builtUpSqft as never);
      }
      expect(out.props.total).toBe((fixtureInput(name).result?.data as { total: number }).total);
      expect(JSON.stringify(out.props).length).toBeLessThanOrEqual(listingCardsSpec.limits.maxBytes);
    });
  }

  test("agent variant carries views, enquiries and viewing requests", () => {
    const item = present("my_listings")!.props.items[0];
    expect(typeof item.views).toBe("number");
    expect(typeof item.enquiries).toBe("number");
    expect(typeof item.viewings).toBe("number");
  });

  test("an empty search is an empty block with a readable fallback", () => {
    const out = present("property_search.empty")!;
    expect(out.empty).toBe(true);
    expect(listingCardsSpec.fallback(out.props, "zh")).toBe("没有找到房源。");
  });

  test("results without property_cards data cannot be shown (→ data-table / no block)", () => {
    expect(present("property_get.compare", {}, { tool: "property_search" })).toBeNull();
    expect(present("property_search", {}, { result: { summary: "x", data: "oops" } })).toBeNull();
  });

  test("old replies' item shape (formatted price, no raw fields) still presents", () => {
    const legacy = { kind: "property_cards", items: [{ title: "Binjai 8", price: "RM 760,000", city: "KLCC", bedrooms: 1, bathrooms: 1, propertyType: "CONDOMINIUM", slug: "binjai-8" }] };
    const out = present("property_search", {}, { result: { summary: "", data: legacy } })!;
    expect(out.props.items).toEqual([{ title: "Binjai 8", price: "RM 760,000", city: "KLCC", bedrooms: 1, bathrooms: 1, propertyType: "CONDOMINIUM", slug: "binjai-8" }]);
  });

  test("named listings come first and are highlighted (no asked sort); options may only point at this result", () => {
    const slugs = [...toolItems("property_search").keys()];
    const last = slugs[slugs.length - 1];
    const unsorted = { ...fixtureInput("property_search"), args: { ...fixtureInput("property_search").args, sort: undefined } };
    const out = present("property_search", {}, { ...unsorted, mentionedListings: [last, "not-in-result"] })!;
    expect(out.props.items[0].slug).toBe(last);
    expect(out.props.highlight).toEqual([last]);
    // an asked sort ("cheapest first") keeps the tool's order; the named listing is only marked
    const sorted = present("property_search", {}, { args: { sort: "price_asc" }, mentionedListings: [last] })!;
    expect(sorted.props.items.map((item) => item.slug)).toEqual(slugs);
    expect(sorted.props.highlight).toEqual([last]);
    const source = listingCardsSpec.sources[0];
    expect(source.checkOptions!(fixtureInput("property_search"), { highlight: [last] })).toBe(true);
    expect(source.checkOptions!(fixtureInput("property_search"), { highlight: ["made-up"] })).toBe(false);
    expect(listingCardsSpec.options!.safeParse({ colour: "red" }).success).toBe(false);
  });

  test("skeleton expects the requested number of cards", () => {
    expect(listingCardsSpec.sources[0].skeleton!({ limit: 4 }, {})).toEqual({ expected: 4 });
    expect(listingCardsSpec.sources[0].skeleton!({}, {})).toEqual({ expected: 8 });
    expect(listingCardsSpec.props.partial().safeParse({ expected: 8 }).success).toBe(true);
  });

  test("my_listings cards are for agents only", () => {
    expect(listingCardsSpec.sources.find((source) => source.tool === "my_listings")?.roles).toEqual(["AGENT"]);
  });
});

describe("listing-cards texts", () => {
  const props = present("property_search")!.props;

  test("fallback in en / zh / ms names every listing and its link", () => {
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = listingCardsSpec.fallback(props, lang);
      for (const item of props.items) expect(text).toContain(`/property/${item.slug}`);
    }
    expect(listingCardsSpec.fallback(props, "ms")).toStartWith(`${props.items.length} hartanah`);
  });

  test("replay stays within the history budget", () => {
    const replay = listingCardsSpec.replay(present("my_listings")!.props, null);
    expect(replay.length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(replay).toContain("agent's own");
  });

  test("merge adds the new listings once and drops the per-query total", () => {
    const search = present("property_search")!.props;
    const saved = present("saved_properties_list")!.props;
    const merged = listingCardsSpec.merge!(search, { ...saved, items: [...search.items, ...saved.items] });
    expect(merged.items.map((item) => item.slug)).toEqual([...new Set([...search.items, ...saved.items].map((item) => item.slug))].slice(0, 20));
    expect(merged.total).toBeUndefined();
    expect(listingCardsSpec.props.safeParse(merged).success).toBe(true);
  });
});

describe("listing-cards view", () => {
  test("renders the site's listing cards with links, prices and the agent facts", () => {
    const props = present("my_listings")!.props;
    const html = renderView(View, testBlock(listingCardsSpec, props), { role: "AGENT" });
    for (const item of props.items) expect(html).toContain(`/property/${item.slug}`);
    expect(html).toContain("views");
  });

  test("Expand and other languages render", () => {
    const props = present("property_search")!.props;
    expect(renderView(View, testBlock(listingCardsSpec, props), { expanded: true, lang: "zh" })).toContain("个房源");
  });

  test("an old reply keeps its Featured listing box", () => {
    const props = present("property_search")!.props;
    const html = renderView(View, testBlock(listingCardsSpec, props, { legacy: true }));
    expect(html).toContain("Featured listing");
    expect(html).toContain("jsx-parser");
    expect(html).toContain(props.items[0].price);
    expect(html).toContain("View listing");
  });

  test("empty result and skeleton", () => {
    const empty = present("property_search.empty")!.props;
    expect(renderView(View, testBlock(listingCardsSpec, empty))).toContain("No listings found.");
    expect(renderSkeleton(Skeleton, { expected: 2 })).toContain("animate-pulse");
  });
});
