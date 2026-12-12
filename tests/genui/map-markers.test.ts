/** map-markers: presenters on real executor output (listings, areas), safety of links and labels, texts, views. */
import { describe, expect, test } from "bun:test";
import { mapMarkersSpec, type MapMarkersProps } from "@/components/genui/blocks/map-markers/spec";
import { Skeleton, View } from "@/components/genui/blocks/map-markers/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, over: Record<string, unknown> = {}, options: Record<string, unknown> = {}) =>
  presentFixture<MapMarkersProps>(mapMarkersSpec, { ...fixtureInput(name), ...over }, options);

type Row = { slug: string; title?: string; name?: string; price?: string; latitude: number | null; longitude: number | null };

describe("map-markers presenters", () => {
  test("found listings become pins with their own coordinates, price and page", () => {
    const items = (fixtureInput("property_search").result!.data as { items: Row[] }).items;
    const out = present("property_search")!;
    const located = items.filter((item) => item.latitude !== null && item.longitude !== null);
    expect(out.props.markers).toHaveLength(located.length);
    out.props.markers.forEach((pin, index) => {
      expect(pin).toMatchObject({ lat: located[index].latitude, lng: located[index].longitude, label: located[index].title, detail: located[index].price, href: `/property/${located[index].slug}`, kind: "property" });
    });
  });

  test("areas become area pins with their active listing count", () => {
    const rows = (fixtureInput("areas_list").result!.data as { rows: (Row & { activeListings: number })[] }).rows;
    const out = present("areas_list")!;
    expect(out.props.markers[0]).toMatchObject({ label: rows[0].name, href: `/areas/${rows[0].slug}`, kind: "area", detail: `${rows[0].activeListings} active listings` });
    expect(mapMarkersSpec.sources.every((source) => !source.default)).toBe(true); // model-selected only
  });

  test("results without a location: counted as unplaced; none placed → no map", () => {
    const items = (fixtureInput("property_search").result!.data as { items: Row[] }).items;
    const oneLost = present("property_search", { result: { summary: "", data: { kind: "property_cards", items: [{ ...items[0], latitude: null }, items[1]] } } })!;
    expect(oneLost.props.markers).toHaveLength(1);
    expect(oneLost.props.unplaced).toBe(1);
    expect(present("property_search", { result: { summary: "", data: { kind: "property_cards", items: [{ ...items[0], latitude: null }] } } })).toBeNull();
    expect(present("property_search.empty")).toBeNull();
  });

  test("links stay on the site; title option; merge keeps each place once", () => {
    const items = (fixtureInput("property_search").result!.data as { items: Row[] }).items;
    const out = present("property_search", { result: { summary: "", data: { kind: "property_cards", items: [{ ...items[0], slug: "x\" onmouseover=\"alert(1)" }] } } });
    expect(out).toBeNull(); // the href fails the site-path rule, so the pin (and the map) is left out
    expect(present("property_search", {}, { title: "Near KLCC" })!.props.title).toBe("Near KLCC");
    const props = present("property_search")!.props;
    expect(mapMarkersSpec.merge!(props, props).markers).toHaveLength(props.markers.length);
  });
});

describe("map-markers texts and view", () => {
  const props = present("property_search")!.props;

  test("fallback in en / zh / ms names every place; replay within budget", () => {
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = mapMarkersSpec.fallback(props, lang);
      for (const pin of props.markers) expect(text).toContain(pin.label);
    }
    expect(mapMarkersSpec.replay(props, null).length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
  });

  test("server render: the map waits for the browser, the places are listed as links", () => {
    const html = renderView(View, testBlock(mapMarkersSpec, props));
    for (const pin of props.markers) expect(html).toContain(`href="${pin.href}"`);
    expect(html).toContain("h-[180px]");
    expect(renderView(View, testBlock(mapMarkersSpec, props), { expanded: true })).toContain("h-[420px]");
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
