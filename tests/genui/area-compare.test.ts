/** area-compare: presenters on real areas_list / market_stats_get output, options, merge, texts, view (AreaTable). */
import { describe, expect, test } from "bun:test";
import { areaCompareSpec, type AreaCompareProps } from "@/components/genui/blocks/area-compare/spec";
import { Skeleton, View } from "@/components/genui/blocks/area-compare/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, renderSkeleton, renderView, testBlock } from "./fixtures/load";

function present(name: string, over: Record<string, unknown> = {}, options: Record<string, unknown> = {}) {
  const input = { ...fixtureInput(name), ...over };
  const source = areaCompareSpec.sources.find((candidate) => candidate.tool === input.tool)!;
  const out = source.present(input, options);
  return out ? { props: areaCompareSpec.props.parse(out.props) as AreaCompareProps, empty: out.empty === true } : null;
}

type AreaData = { slug: string; name: string; state: string; activeListings: number; medianPrice: number | null; medianPsf: number | null; rentalYield: number | null; yoyGrowth: number | null };

describe("area-compare presenters", () => {
  test("areas_list (default) → every area with the tool's own figures, in the tool's order", () => {
    const out = present("areas_list")!;
    const data = fixtureInput("areas_list").result?.data as { rows: AreaData[]; total: number };
    expect(out.props.source).toBe("areas");
    expect(out.props.rows).toEqual(data.rows.map((area) => ({ slug: area.slug, name: area.name, state: area.state, price: area.medianPrice, psf: area.medianPsf, listings: area.activeListings, rentalYield: area.rentalYield, yoy: area.yoyGrowth })));
    expect(out.props.columns).toEqual(["listings", "price", "psf", "rentalYield", "yoy"]);
    expect(out.props.sort).toBe("listings");
    expect(out.props.total).toBe(data.total);
    expect(out.props.link).toBe("/areas");
    expect(areaCompareSpec.sources.find((source) => source.tool === "areas_list")?.default).toBe(true);
  });

  test("no areas → empty", () => {
    const out = present("areas_list.empty")!;
    expect(out.empty).toBe(true);
    expect(areaCompareSpec.fallback(out.props, "en")).toBe("No areas found.");
  });

  test("market_stats_get (model-selected): the newest row of every area; other scopes left out", () => {
    const out = present("market_stats_get.areas")!;
    const rows = (fixtureInput("market_stats_get.areas").result?.data as { rows: { scope: string; scopeValue: string; medianPsf: number; state?: string }[] }).rows;
    expect(out.props.source).toBe("market");
    expect(out.props.columns).toEqual(["price", "psf", "volume", "yoy"]);
    expect(out.props.rows.map((row) => row.slug)).toEqual(rows.filter((row) => row.scope === "AREA").map((row) => row.scopeValue));
    expect(out.props.rows[0].state).toBe(rows[0].state!);
    expect(out.props.period).toBe("2026-11");
    expect(out.props.sort).toBe("psf");
    // the default "latest of every series" result: only its area rows
    const mixed = present("market_stats_get")!;
    expect(mixed.props.rows.length).toBeGreaterThan(0);
    // a result without area rows cannot be shown
    expect(present("market_stats_get.trend")).toBeNull();
  });

  test("options: sort must be a column of the result; unknown keys rejected", () => {
    const source = areaCompareSpec.sources[0];
    expect(source.checkOptions!(fixtureInput("areas_list"), { sort: "rentalYield" })).toBe(true);
    expect(source.checkOptions!(fixtureInput("areas_list"), { sort: "volume" })).toBe(false);
    expect(present("areas_list", {}, { sort: "psf", title: "Klang Valley" })!.props).toMatchObject({ sort: "psf", title: "Klang Valley" });
    expect(areaCompareSpec.options!.safeParse({ highlight: ["klcc"] }).success).toBe(false);
  });

  test("options.areas keeps only the asked areas (name or slug, any case, asked order); all must be in the result", () => {
    const picked = present("areas_list", {}, { areas: ["KLCC", "mont-kiara", "klcc"] })!.props;
    expect(picked.rows.map((row) => row.slug)).toEqual(["klcc", "mont-kiara"]);
    expect(picked.sort).toBeUndefined();
    expect(picked.total).toBeUndefined();
    expect(present("areas_list", {}, { areas: ["Mont Kiara", "KLCC"], sort: "psf" })!.props.sort).toBe("psf");
    const market = present("market_stats_get.areas", {}, { areas: ["bangsar", "Ampang"] })!.props;
    expect(market.rows.map((row) => row.slug)).toEqual(["bangsar", "ampang"]);
    expect(market.period).toBe("2026-11");
    const [areas, stats] = areaCompareSpec.sources;
    expect(areas.checkOptions!(fixtureInput("areas_list"), { areas: ["klcc", "Mont Kiara"] })).toBe(true);
    expect(areas.checkOptions!(fixtureInput("areas_list"), { areas: ["klcc", "Atlantis"] })).toBe(false);
    expect(stats.checkOptions!(fixtureInput("market_stats_get.areas"), { areas: ["Cheras"] })).toBe(true);
    expect(areaCompareSpec.options!.safeParse({ areas: [] }).success).toBe(false);
    // without the option every area stays (unchanged default)
    expect(present("areas_list")!.props.rows.length).toBe(16);
    expect(areas.skeleton!({}, { areas: ["a", "b"] })).toEqual({ expected: 2 });
  });

  test("merge appends new areas of the same tool once; another tool's rows make a separate block", () => {
    const all = present("areas_list")!.props;
    const firstTwo = { ...all, rows: all.rows.slice(0, 2) };
    const merged = areaCompareSpec.merge!(firstTwo, all);
    expect(merged.rows.map((row) => row.slug)).toEqual(all.rows.map((row) => row.slug));
    expect(merged.total).toBeUndefined();
    expect(() => areaCompareSpec.merge!(all, present("market_stats_get.areas")!.props)).toThrow();
  });
});

describe("area-compare texts", () => {
  const props = present("areas_list")!.props;

  test("fallback names every area with its page in en / zh / ms", () => {
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = areaCompareSpec.fallback(props, lang);
      for (const row of props.rows) expect(text).toContain(`/areas/${row.slug}`);
    }
    expect(areaCompareSpec.fallback(props, "zh")).toStartWith("16 个地区");
  });

  test("replay stays within the history budget", () => {
    const replay = areaCompareSpec.replay(props, null);
    expect(replay.length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(replay).toStartWith("16 areas (listings, price, psf, rentalYield, yoy; sorted listings)");
  });
});

describe("area-compare view", () => {
  test("renders the site's AreaTable with links, translated headers and the Listings chips", () => {
    const html = renderView(View, testBlock(areaCompareSpec, props()), { lang: "zh" });
    expect(html).toContain('data-testid="area-table-scroll"');
    expect(html).toContain('href="/areas/mont-kiara"');
    expect(html).toContain("租金回报率");
    expect(html).toContain("Mont Kiara的房源");
  });

  test("read-only replies have no chips; Expand lifts the height cap", () => {
    const html = renderView(View, testBlock(areaCompareSpec, props()), { readOnly: true, expanded: true });
    expect(html).not.toContain("Listings in");
    expect(html).toContain("max-h-none");
  });

  test("empty and skeleton", () => {
    expect(renderView(View, testBlock(areaCompareSpec, present("areas_list.empty")!.props))).toContain("No areas found.");
    expect(renderSkeleton(Skeleton, { expected: 3 })).toContain("animate-pulse");
  });

  function props() {
    return present("areas_list")!.props;
  }
});
