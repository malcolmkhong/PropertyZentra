/**
 * market-trend (GENUI-DESIGN.md §3.3): monthly median price / psf / volume of one or more market
 * series (national, a state, an area, a property type) as a line chart in the style of the site's
 * market charts. Props come only from market_stats_get's `market_series` data
 * (src/lib/ai/tools/executors/market-reads.ts). A result with one period per series is a snapshot,
 * not a trend: the presenter declines it (the step's table, or `market-kpis` when the model asks).
 * Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { formatPeriod, formatPsf, formatRM } from "@/lib/core/format";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

const MAX_SERIES = 6;
const MAX_POINTS = 60;

/** The periods the chart offers (months of market_stats_get). */
export const TREND_PERIODS = [6, 12, 24] as const;

export const TREND_METRICS = ["price", "psf", "volume"] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];

const trendPoint = z.object({
  /** "2026-11" */
  period: z.string().min(1).max(10),
  medianPrice: z.number(),
  medianPsf: z.number(),
  volume: z.number(),
  yoy: z.number().nullable().optional(),
});
export type TrendPoint = z.infer<typeof trendPoint>;

const trendSeries = z.object({
  /** NATIONAL | STATE | AREA | TYPE */
  scope: z.string().min(1).max(20),
  scopeValue: z.string().min(1).max(80),
  /** shown name ("Mont Kiara", "Selangor", "Condominium") as the tool wrote it */
  name: z.string().min(1).max(80),
  /** oldest → newest */
  points: z.array(trendPoint).min(1).max(MAX_POINTS),
});
export type TrendSeries = z.infer<typeof trendSeries>;

const marketTrendProps = z.object({
  series: z.array(trendSeries).max(MAX_SERIES),
  metric: z.enum(TREND_METRICS),
  /** the `months` the tool was asked for */
  months: z.number().int().positive().max(60).optional(),
  /** series of the result left out of the chart (more than MAX_SERIES) */
  hiddenSeries: z.number().int().positive().optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** the site page with the full data ("/market-intelligence") */
  link: z.string().optional(),
});
export type MarketTrendProps = z.infer<typeof marketTrendProps>;

const marketTrendOptions = z.strictObject({
  metric: z.enum(TREND_METRICS).optional(),
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type MarketTrendOptions = z.infer<typeof marketTrendOptions>;

/** The metric the user switched to (saved with the block). */
const marketTrendState = z.object({ metric: z.enum(TREND_METRICS).optional() });
export type MarketTrendState = z.infer<typeof marketTrendState>;

const seriesRow = z.object({ scope: z.string(), scopeValue: z.string(), name: z.string(), state: z.string().optional(), period: z.string(), medianPrice: z.number(), medianPsf: z.number(), volume: z.number(), yoy: z.number().nullable().optional() });
const toolData = z.object({ kind: z.literal("market_series"), sort: z.string().optional(), months: z.number().optional(), rows: z.array(z.unknown()) });
type SeriesRow = z.infer<typeof seriesRow>;

/** The tool's rows (unreadable rows skipped), whatever their sort. */
export function marketRows(data: unknown): SeriesRow[] | null {
  const parsed = toolData.safeParse(data);
  if (!parsed.success) return null;
  return parsed.data.rows.flatMap((row) => {
    const checked = seriesRow.safeParse(row);
    return checked.success ? [checked.data] : [];
  });
}

/** Rows grouped by series (scope + scope value) in first-seen order, points oldest → newest. */
export function groupSeries(rows: SeriesRow[]): TrendSeries[] {
  const byKey = new Map<string, TrendSeries>();
  for (const row of rows) {
    const key = `${row.scope}|${row.scopeValue}`;
    const series = byKey.get(key) ?? { scope: row.scope, scopeValue: row.scopeValue, name: row.name, points: [] };
    if (!series.points.some((point) => point.period === row.period)) {
      series.points.push({ period: row.period, medianPrice: row.medianPrice, medianPsf: row.medianPsf, volume: row.volume, ...(row.yoy !== undefined ? { yoy: row.yoy } : {}) });
    }
    byKey.set(key, series);
  }
  return [...byKey.values()].map((series) => ({ ...series, points: [...series.points].sort((a, b) => a.period.localeCompare(b.period)).slice(-MAX_POINTS) }));
}

/** The metric the result is about: the tool's sort (psf / volume), else the median price. */
function metricOfSort(sort: string | undefined): TrendMetric {
  if (sort?.startsWith("PSF")) return "psf";
  if (sort?.startsWith("VOLUME")) return "volume";
  return "price";
}

function presentTrend(input: PresentInput, options: MarketTrendOptions): PresentResult<MarketTrendProps> {
  const rows = marketRows(input.result?.data);
  if (!rows) return null;
  const data = toolData.parse(input.result?.data);
  const metric = options.metric ?? metricOfSort(data.sort);
  const extra = {
    ...(data.months !== undefined ? { months: data.months } : {}),
    ...(options.title ? { title: options.title } : {}),
    ...(input.result?.link ? { link: input.result.link } : {}),
  };
  if (rows.length === 0) return { props: { series: [], metric, ...extra }, empty: true };
  const series = groupSeries(rows);
  // one period per series is a snapshot (latest values), not a trend
  if (series.every((one) => one.points.length < 2)) return null;
  const hidden = series.length - MAX_SERIES;
  return { props: { series: series.slice(0, MAX_SERIES), metric, ...extra, ...(hidden > 0 ? { hiddenSeries: hidden } : {}) } };
}

export const MARKET_TREND_TEXT: Record<ChatLanguage, { metrics: Record<TrendMetric, string>; trend: string; months: string; none: string; more: string; switchTo: string; open: string; period: string; periodLabel: string }> = {
  en: { metrics: { price: "Median price", psf: "Median psf", volume: "Transactions" }, trend: "{metric} trend", months: "last {n} months", none: "No market statistics for this question.", more: "+{n} more series in the data", switchTo: "Show {metric}", open: "Market intelligence", period: "{n} mo", periodLabel: "Period" },
  zh: { metrics: { price: "价格中位数", psf: "每平方尺中位价", volume: "成交量" }, trend: "{metric}走势", months: "近 {n} 个月", none: "没有符合条件的市场统计数据。", more: "数据中还有 {n} 个系列", switchTo: "显示{metric}", open: "市场情报", period: "{n} 个月", periodLabel: "时间范围" },
  ms: { metrics: { price: "Harga median", psf: "Psf median", volume: "Transaksi" }, trend: "Trend {metric}", months: "{n} bulan terakhir", none: "Tiada statistik pasaran untuk soalan ini.", more: "+{n} siri lagi dalam data", switchTo: "Tunjuk {metric}", open: "Risikan pasaran", period: "{n} bln", periodLabel: "Tempoh" },
};

/** One point's value of a metric as the site writes it ("RM 1,200,000", "RM 780 psf", "39"). */
export function trendValueText(metric: TrendMetric, point: TrendPoint): string {
  if (metric === "price") return formatRM(point.medianPrice);
  if (metric === "psf") return formatPsf(point.medianPsf);
  return point.volume.toLocaleString("en-MY");
}

export function trendValue(metric: TrendMetric, point: TrendPoint): number {
  return metric === "price" ? point.medianPrice : metric === "psf" ? point.medianPsf : point.volume;
}

const contains = (text: string, part: string) => text.toLowerCase().includes(part.toLowerCase());

/**
 * The chart's heading: the model's title, then "Median psf trend" and "last 12 months" unless the
 * title already says them. A title naming the metric the user switched away from no longer fits:
 * the series names stand in for it.
 */
export function trendHeading(props: Pick<MarketTrendProps, "title" | "metric" | "months" | "series">, metric: TrendMetric, lang: ChatLanguage): string {
  const text = MARKET_TREND_TEXT[lang];
  const stale = !!props.title && metric !== props.metric && contains(props.title, text.metrics[props.metric]);
  const title = stale ? props.series.map((series) => series.name).join(", ") : props.title ?? "";
  const trend = fillText(text.trend, { metric: text.metrics[metric] });
  const months = props.months ? fillText(text.months, { n: props.months }) : "";
  return [
    title,
    title && contains(title, text.metrics[metric]) ? "" : trend,
    title && months && contains(title, months) ? "" : months,
  ].filter(Boolean).join(" · ");
}

/** Decimals that keep neighbouring axis ticks apart: from the ~4 steps across the values' range, in the unit shown. */
function tickDecimals(values: readonly number[], unit: number, max: number): number {
  const finite = values.filter(Number.isFinite);
  if (finite.length < 2) return 0;
  const step = (Math.max(...finite) - Math.min(...finite)) / 4 / unit;
  if (!(step > 0)) return 0;
  return Math.min(max, Math.max(0, Math.ceil(-Math.log10(step))));
}

/**
 * Y-axis tick text for the chart's values: "1.05m" / "1.10m" when the prices are close together
 * (never five ticks of "1.1m"), "350k", psf as whole ringgit (one decimal for a flat line).
 */
export function trendAxisFormatter(metric: TrendMetric, values: readonly number[]): (value: number) => string {
  if (metric === "psf" || metric === "volume") {
    const decimals = tickDecimals(values, 1, 1);
    return (value) => value.toFixed(decimals);
  }
  const top = Math.max(0, ...values.filter(Number.isFinite).map(Math.abs));
  const [unit, suffix] = top >= 1_000_000 ? [1_000_000, "m"] : top >= 1_000 ? [1_000, "k"] : [1, ""];
  const decimals = Math.max(unit === 1_000_000 ? 1 : 0, tickDecimals(values, unit, 3));
  return (value) => `${(value / unit).toFixed(decimals)}${suffix}`;
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const marketTrendSpec = defineComponent<MarketTrendProps, MarketTrendOptions, MarketTrendState>({
  id: "market-trend",
  version: 1,
  title: { en: "Market trend", zh: "市场走势", ms: "Trend pasaran" },
  whenToUse: "market_stats_get with months (a trend): line chart per area/state/type; options.metric price|psf|volume; trends of one turn join one chart automatically.",
  props: marketTrendProps,
  options: marketTrendOptions,
  state: marketTrendState,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: "market_stats_get", default: true, present: presentTrend }],
  actions: {
    metric: { kind: "state", persist: true },
    // another period re-reads the statistics without the AI (one stored source: single-series blocks only)
    period: { kind: "rerun", tool: "market_stats_get", allowArgs: ["months"] },
    open: { kind: "navigate" },
  },
  variants: {
    narrow: "180 px chart, legend below, at most 4 x-axis ticks, metric switch above",
    regular: "220 px chart, legend below, metric switch above",
    wide: "260 px chart (Expand dialog)",
  },
  limits: { maxItems: MAX_SERIES * MAX_POINTS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const text = MARKET_TREND_TEXT[lang];
    if (props.series.length === 0) return text.none;
    const head = trendHeading(props, props.metric, lang);
    const lines = props.series.map((series) => {
      const first = series.points[0];
      const last = series.points[series.points.length - 1];
      return series.points.length > 1
        ? `- ${series.name}: ${formatPeriod(first.period)} ${trendValueText(props.metric, first)} → ${formatPeriod(last.period)} ${trendValueText(props.metric, last)}`
        : `- ${series.name}: ${formatPeriod(last.period)} ${trendValueText(props.metric, last)}`;
    });
    return [head, ...lines, ...(props.hiddenSeries ? [fillText(text.more, { n: props.hiddenSeries })] : [])].join("\n");
  },
  replay(props, state) {
    if (props.series.length === 0) return "market trend: no data";
    const metric = state?.metric ?? props.metric;
    return clip(`market trend ${props.series.map((series) => series.name).join(", ")} · ${metric}${props.months ? ` · ${props.months} mo` : ""}${state?.metric && state.metric !== props.metric ? " (user switched)" : ""}`, GENUI_LIMITS.replayMaxChars);
  },
  // two trend look-ups in one turn (KLCC, then Mont Kiara) become one chart with two series
  autoMerge: true,
  merge(current, incoming) {
    const seen = new Set(current.series.map((series) => `${series.scope}|${series.scopeValue}`));
    const added = incoming.series.filter((series) => !seen.has(`${series.scope}|${series.scopeValue}`));
    const series = [...current.series, ...added].slice(0, MAX_SERIES);
    const hidden = (current.hiddenSeries ?? 0) + (incoming.hiddenSeries ?? 0) + current.series.length + added.length - series.length;
    return {
      series,
      metric: current.metric,
      ...(current.months !== undefined && current.months === incoming.months ? { months: current.months } : {}),
      ...(hidden > 0 ? { hiddenSeries: hidden } : {}),
      // a title written for one series ("KLCC — median psf") no longer fits once series are added
      ...(current.title && (added.length === 0 || incoming.title === current.title) ? { title: current.title } : {}),
      ...(current.link ? { link: current.link } : {}),
    };
  },
});
