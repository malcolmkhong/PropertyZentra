/** market-trend: presenter on real market_stats_get output (trend / snapshot / empty), options, merge, texts, view. */
import { describe, expect, test } from "bun:test";
import { marketTrendSpec, type MarketTrendProps } from "@/components/genui/blocks/market-trend/spec";
import { Skeleton, View } from "@/components/genui/blocks/market-trend/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, options: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  presentFixture<MarketTrendProps>(marketTrendSpec, { ...fixtureInput(name), ...over }, options);

type Row = { scope: string; scopeValue: string; name: string; period: string; medianPrice: number; medianPsf: number; volume: number; yoy: number | null };
const toolRows = (name: string) => (fixtureInput(name).result?.data as { rows: Row[] }).rows;

describe("market-trend presenter", () => {
  test("a 12-month state trend → one series per state, oldest → newest, the tool's own values", () => {
    const out = present("market_stats_get.trend")!;
    expect(out.empty).toBe(false);
    const rows = toolRows("market_stats_get.trend");
    expect(out.props.series.map((series) => series.scopeValue)).toEqual([...new Set(rows.map((row) => row.scopeValue))]);
    for (const series of out.props.series) {
      const periods = series.points.map((point) => point.period);
      expect(periods).toEqual([...periods].sort());
      expect(series.points.length).toBe(12);
      for (const point of series.points) {
        const raw = rows.find((row) => row.scopeValue === series.scopeValue && row.period === point.period)!;
        expect(point).toEqual({ period: raw.period, medianPrice: raw.medianPrice, medianPsf: raw.medianPsf, volume: raw.volume, yoy: raw.yoy });
      }
    }
    expect(out.props.months).toBe(12);
    expect(out.props.metric).toBe("price");
    expect(out.props.link).toBe("/market-intelligence");
    expect(JSON.stringify(out.props).length).toBeLessThanOrEqual(marketTrendSpec.limits.maxBytes);
  });

  test("one area's trend is a single series", () => {
    const out = present("market_stats_get.area-trend")!;
    expect(out.props.series).toHaveLength(1);
    expect(out.props.series[0].name).toBe("Mont Kiara");
  });

  test("latest values (one period per series) are not a trend → declined (table / market-kpis)", () => {
    expect(present("market_stats_get")).toBeNull();
    expect(present("market_stats_get.latest")).toBeNull();
  });

  test("no statistics → empty block with a readable fallback", () => {
    const out = present("market_stats_get.empty")!;
    expect(out.empty).toBe(true);
    expect(marketTrendSpec.fallback(out.props, "ms")).toBe("Tiada statistik pasaran untuk soalan ini.");
  });

  test("results without market_series data cannot be shown", () => {
    expect(present("areas_list", {}, { tool: "market_stats_get" })).toBeNull();
    expect(present("market_stats_get.trend", {}, { result: { summary: "x", data: "oops" } })).toBeNull();
  });

  test("options: metric, title; the sort picks the metric; unknown keys rejected", () => {
    expect(present("market_stats_get.trend", { metric: "psf", title: "States" })!.props).toMatchObject({ metric: "psf", title: "States" });
    const sortedByPsf = { ...fixtureInput("market_stats_get.trend").result, data: { ...(fixtureInput("market_stats_get.trend").result!.data as object), sort: "PSF_DESC" } };
    expect(present("market_stats_get.trend", {}, { result: sortedByPsf })!.props.metric).toBe("psf");
    expect(marketTrendSpec.options!.safeParse({ metric: "yield" }).success).toBe(false);
    expect(marketTrendSpec.options!.safeParse({ colour: "red" }).success).toBe(false);
  });

  test("more than 6 series: the first 6 are drawn, the rest counted", () => {
    const rows = toolRows("market_stats_get.trend");
    const many = Array.from({ length: 8 }, (_, index) => rows.slice(0, 2).map((row) => ({ ...row, scopeValue: `s${index}`, name: `Series ${index}` }))).flat();
    const data = { kind: "market_series", sort: "SCOPE", rows: many };
    const out = present("market_stats_get.trend", {}, { result: { summary: "", data } })!;
    expect(out.props.series).toHaveLength(6);
    expect(out.props.hiddenSeries).toBe(2);
  });
});

describe("market-trend texts and merge", () => {
  const states = present("market_stats_get.trend")!.props;
  const area = present("market_stats_get.area-trend")!.props;

  test("fallback names every series with its first and last value in en / zh / ms", () => {
    const text = marketTrendSpec.fallback(states, "en");
    expect(text).toStartWith("Median price trend · last 12 months");
    for (const series of states.series) expect(text).toContain(series.name);
    expect(marketTrendSpec.fallback(states, "zh")).toContain("价格中位数走势");
    expect(marketTrendSpec.fallback(area, "ms")).toContain("Mont Kiara");
  });

  test("replay stays within the history budget and notes the user's metric", () => {
    const replay = marketTrendSpec.replay(states, { metric: "psf" });
    expect(replay.length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(replay).toContain("psf");
    expect(replay).toContain("user switched");
  });

  test("a merge adds a new series once and keeps the first block's metric", () => {
    const merged = marketTrendSpec.merge!(area, { ...states, metric: "psf" });
    expect(merged.series.map((series) => series.name)).toEqual(["Mont Kiara", ...states.series.map((series) => series.name)].slice(0, 6));
    expect(merged.metric).toBe("price");
    expect(marketTrendSpec.merge!(area, area).series).toHaveLength(1);
    expect(marketTrendSpec.props.safeParse(merged).success).toBe(true);
  });

  test("state schema: metric only", () => {
    expect(marketTrendSpec.state!.safeParse({ metric: "volume" }).success).toBe(true);
    expect(marketTrendSpec.state!.safeParse({ metric: "rent" }).success).toBe(false);
  });
});

describe("market-trend view", () => {
  test("renders the metric switch, the legend with the latest values and the page link", () => {
    const props = present("market_stats_get.trend")!.props;
    const html = renderView(View, testBlock(marketTrendSpec, props));
    for (const label of ["Median price", "Median psf", "Transactions"]) expect(html).toContain(label);
    for (const series of props.series) expect(html).toContain(series.name);
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('href="/market-intelligence"');
  });

  test("the user's metric (state) wins over the presented one; other languages render", () => {
    const props = present("market_stats_get.area-trend")!.props;
    const html = renderView(View, testBlock(marketTrendSpec, props), { state: { metric: "psf" }, lang: "zh", expanded: true });
    expect(html).toContain("每平方尺中位价走势");
    expect(html).toContain("psf");
  });

  test("empty result and skeleton", () => {
    const empty = present("market_stats_get.empty")!.props;
    expect(renderView(View, testBlock(marketTrendSpec, empty))).toContain("No market statistics");
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
