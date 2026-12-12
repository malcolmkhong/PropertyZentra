/** market-kpis: presenters on real transactions_summary / market_stats_get output, texts, view. */
import { describe, expect, test } from "bun:test";
import { marketKpisSpec, type MarketKpisProps } from "@/components/genui/blocks/market-kpis/spec";
import { Skeleton, View } from "@/components/genui/blocks/market-kpis/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, renderSkeleton, renderView, testBlock } from "./fixtures/load";

/** Presents with the source of the fixture's tool (presentFixture takes the first source with a matching tool). */
function present(name: string, over: Record<string, unknown> = {}, options: Record<string, unknown> = {}) {
  const input = { ...fixtureInput(name), ...over };
  const source = marketKpisSpec.sources.find((candidate) => candidate.tool === input.tool)!;
  const out = source.present(input, options);
  return out ? { props: marketKpisSpec.props.parse(out.props) as MarketKpisProps, empty: out.empty === true } : null;
}

type Summary = { item: { count: number; avgPrice: number; avgPsf: number; minPrice: number; maxPrice: number; year: number | null; propertyType: string | null }; byType: { label: string; count: number; avgPrice: number; avgPsf: number }[] };
const summary = (name: string) => fixtureInput(name).result?.data as Summary;

describe("market-kpis presenters", () => {
  test("transactions_summary (default) → count, averages, price range and the by-type rows as the tool wrote them", () => {
    const out = present("transactions_summary")!;
    const data = summary("transactions_summary");
    expect(out.empty).toBe(false);
    expect(out.props.source).toBe("transactions");
    expect(out.props.groups[0].kpis).toEqual([
      { metric: "count", value: data.item.count },
      { metric: "avgPrice", value: data.item.avgPrice },
      { metric: "avgPsf", value: data.item.avgPsf },
      { metric: "priceRange", value: data.item.minPrice, value2: data.item.maxPrice },
    ]);
    expect(out.props.breakdown).toEqual(data.byType.map(({ label, count, avgPrice, avgPsf }) => ({ label, count, avgPrice, avgPsf })));
    expect(out.props.link).toBe("/market-intelligence");
    expect(marketKpisSpec.sources.find((source) => source.tool === "transactions_summary")?.default).toBe(true);
  });

  test("year and property type filters reach the heading", () => {
    const out = present("transactions_summary.year")!;
    expect(out.props.groups[0]).toMatchObject({ year: 2025, propertyType: "CONDOMINIUM" });
    expect(marketKpisSpec.fallback(out.props, "en")).toStartWith("All transactions · 2025 · Condominium:");
  });

  test("no records → empty", () => {
    const data = summary("transactions_summary");
    const none = { ...data, item: { ...data.item, count: 0, avgPrice: null, avgPsf: null, minPrice: null, maxPrice: null }, byType: [] };
    const out = present("transactions_summary", { result: { summary: "", data: { kind: "summary", ...none } } })!;
    expect(out.empty).toBe(true);
    expect(marketKpisSpec.fallback(out.props, "zh")).toBe("没有符合条件的成交记录。");
  });

  test("older summary data (count and averages only) still presents", () => {
    const out = present("transactions_summary", { result: { summary: "", data: { kind: "summary", item: { count: 3, avgPrice: 500000, avgPsf: 450 } } } })!;
    expect(out.props.groups[0].kpis.map((item) => item.metric)).toEqual(["count", "avgPrice", "avgPsf"]);
  });

  test("market_stats_get latest values of one area (model-selected) → median price, psf, volume", () => {
    const out = present("market_stats_get.latest")!;
    const row = (fixtureInput("market_stats_get.latest").result?.data as { rows: Record<string, number | string | null>[] }).rows[0];
    expect(out.props.groups).toEqual([{ name: "Cheras", scope: "AREA", period: String(row.period), kpis: [
      { metric: "medianPrice", value: row.medianPrice as number },
      { metric: "medianPsf", value: row.medianPsf as number },
      { metric: "volume", value: row.volume as number },
    ] }]);
    expect(marketKpisSpec.sources.find((source) => source.tool === "market_stats_get")?.default).toBeUndefined();
  });

  test("a trend uses each series' newest period; more than 4 series cannot be tiles", () => {
    const out = present("market_stats_get.trend")!;
    expect(out.props.groups).toHaveLength(4);
    for (const group of out.props.groups) expect(group.period).toBe("2026-11");
    expect(present("market_stats_get")).toBeNull();
  });

  test("a yoy figure becomes its own tile", () => {
    const data = fixtureInput("market_stats_get.latest").result!.data as { rows: object[] };
    const out = present("market_stats_get.latest", { result: { summary: "", data: { ...data, rows: [{ ...data.rows[0], yoy: -2.5 }] } } })!;
    expect(out.props.groups[0].kpis.at(-1)).toEqual({ metric: "yoy", value: -2.5 });
  });

  test("malformed data cannot be shown", () => {
    expect(present("transactions_summary", { result: { summary: "", data: { kind: "summary", item: { id: "x" } } } })).toBeNull();
    expect(present("market_stats_get.latest", { result: { summary: "", data: "oops" } })).toBeNull();
  });
});

describe("market-kpis texts", () => {
  test("fallback lists every tile in en / zh / ms; replay within budget", () => {
    const props = present("transactions_summary")!.props;
    expect(marketKpisSpec.fallback(props, "en")).toContain("- Transactions:");
    expect(marketKpisSpec.fallback(props, "zh")).toContain("按房产类型");
    expect(marketKpisSpec.fallback(props, "ms")).toContain("Harga purata");
    const replay = marketKpisSpec.replay(present("market_stats_get.trend")!.props, null);
    expect(replay.length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
  });
});

describe("market-kpis view", () => {
  test("renders StatCard tiles, the by-type list and the page link", () => {
    const props = present("transactions_summary")!.props;
    const html = renderView(View, testBlock(marketKpisSpec, props));
    expect(html).toContain("Average price");
    expect(html).toContain("By property type");
    expect(html).toContain(props.breakdown![0].label);
    expect(html).toContain('href="/market-intelligence"');
  });

  test("market tiles with a YoY trend, other language, Expand", () => {
    const data = fixtureInput("market_stats_get.latest").result!.data as { rows: object[] };
    const props = present("market_stats_get.latest", { result: { summary: "", data: { ...data, rows: [{ ...data.rows[0], yoy: 3.2 }] } } })!.props;
    const html = renderView(View, testBlock(marketKpisSpec, props), { lang: "ms", expanded: true });
    expect(html).toContain("Harga median");
    expect(html).toContain("+3.2%");
  });

  test("skeleton", () => {
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
