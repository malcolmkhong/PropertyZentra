/**
 * market-kpis (GENUI-DESIGN.md §3.3): headline market figures as the site's StatCard tiles —
 * transactions_summary (count, average price / psf, price range, by property type) and, when the
 * model asks for it, the latest market_stats_get values of up to 4 series (median price, psf,
 * volume, change vs last year). Props come only from the tools' raw `data`
 * (src/lib/ai/tools/executors/market-reads.ts). Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { formatPeriod, formatPsf, formatRM, labelize } from "@/lib/core/format";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";
import { marketRows } from "../market-trend/spec";

const MAX_GROUPS = 4;
const MAX_BREAKDOWN = 8;

export const KPI_METRICS = ["medianPrice", "medianPsf", "volume", "yoy", "count", "avgPrice", "avgPsf", "priceRange"] as const;
export type KpiMetric = (typeof KPI_METRICS)[number];

const kpi = z.object({
  metric: z.enum(KPI_METRICS),
  value: z.number(),
  /** priceRange: the highest price (value = the lowest) */
  value2: z.number().optional(),
});
export type Kpi = z.infer<typeof kpi>;

const kpiGroup = z.object({
  /** series name ("Cheras") — market statistics */
  name: z.string().max(80).optional(),
  scope: z.string().max(20).optional(),
  period: z.string().max(10).optional(),
  /** transactions_summary filters */
  year: z.number().int().optional(),
  propertyType: z.string().max(40).optional(),
  kpis: z.array(kpi).min(1).max(KPI_METRICS.length),
});
export type KpiGroup = z.infer<typeof kpiGroup>;

const breakdownRow = z.object({ label: z.string().max(60), count: z.number(), avgPrice: z.number().nullable(), avgPsf: z.number().nullable() });

const marketKpisProps = z.object({
  /** market statistics (latest values) or transaction records */
  source: z.enum(["market", "transactions"]),
  groups: z.array(kpiGroup).max(MAX_GROUPS),
  /** transactions by property type, most records first */
  breakdown: z.array(breakdownRow).max(MAX_BREAKDOWN).optional(),
  /** transaction records on file ("YYYY-MM-DD"), whatever the filters */
  availableFrom: z.string().max(10).optional(),
  availableTo: z.string().max(10).optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  link: z.string().optional(),
});
export type MarketKpisProps = z.infer<typeof marketKpisProps>;

const marketKpisOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type MarketKpisOptions = z.infer<typeof marketKpisOptions>;

const common = (input: PresentInput, options: MarketKpisOptions) => ({
  ...(options.title ? { title: options.title } : {}),
  ...(input.result?.link ? { link: input.result.link } : {}),
});

/** Latest values of each series in a market_stats_get result (newest period per series); null for more than 4 series. */
function presentMarket(input: PresentInput, options: MarketKpisOptions): PresentResult<MarketKpisProps> {
  const rows = marketRows(input.result?.data);
  if (!rows) return null;
  if (rows.length === 0) return { props: { source: "market", groups: [], ...common(input, options) }, empty: true };
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const key = `${row.scope}|${row.scopeValue}`;
    const current = latest.get(key);
    if (!current || row.period > current.period) latest.set(key, row);
  }
  if (latest.size > MAX_GROUPS) return null;
  const groups: KpiGroup[] = [...latest.values()].map((row) => ({
    name: row.name,
    scope: row.scope,
    period: row.period,
    kpis: [
      { metric: "medianPrice", value: row.medianPrice },
      { metric: "medianPsf", value: row.medianPsf },
      { metric: "volume", value: row.volume },
      ...(row.yoy != null ? [{ metric: "yoy" as const, value: row.yoy }] : []),
    ],
  }));
  return { props: { source: "market", groups, ...common(input, options) } };
}

const summaryData = z.object({
  kind: z.literal("summary"),
  item: z.object({
    count: z.number(),
    avgPrice: z.number().nullable().optional(),
    avgPsf: z.number().nullable().optional(),
    minPrice: z.number().nullable().optional(),
    maxPrice: z.number().nullable().optional(),
    year: z.number().nullable().optional(),
    propertyType: z.string().nullable().optional(),
    availableFrom: z.string().nullable().optional(),
    availableTo: z.string().nullable().optional(),
  }),
  byType: z.array(z.object({ label: z.string(), count: z.number(), avgPrice: z.number().nullable(), avgPsf: z.number().nullable() })).optional(),
});

/** Count, averages, price range and the by-type rows of a transactions_summary result. */
function presentTransactions(input: PresentInput, options: MarketKpisOptions): PresentResult<MarketKpisProps> {
  const data = summaryData.safeParse(input.result?.data);
  if (!data.success) return null;
  const { item, byType } = data.data;
  const kpis: Kpi[] = [
    { metric: "count", value: item.count },
    ...(item.avgPrice != null ? [{ metric: "avgPrice" as const, value: item.avgPrice }] : []),
    ...(item.avgPsf != null ? [{ metric: "avgPsf" as const, value: item.avgPsf }] : []),
    ...(item.minPrice != null && item.maxPrice != null ? [{ metric: "priceRange" as const, value: item.minPrice, value2: item.maxPrice }] : []),
  ];
  const group: KpiGroup = {
    kpis,
    ...(item.year != null ? { year: item.year } : {}),
    ...(item.propertyType ? { propertyType: item.propertyType } : {}),
  };
  const props: MarketKpisProps = {
    source: "transactions",
    groups: [group],
    ...(byType?.length ? { breakdown: byType.slice(0, MAX_BREAKDOWN).map(({ label, count, avgPrice, avgPsf }) => ({ label, count, avgPrice, avgPsf })) } : {}),
    ...(item.availableFrom ? { availableFrom: item.availableFrom } : {}),
    ...(item.availableTo ? { availableTo: item.availableTo } : {}),
    ...common(input, options),
  };
  return { props, empty: item.count === 0 };
}

export const MARKET_KPIS_TEXT: Record<ChatLanguage, {
  metrics: Record<KpiMetric, string>;
  allTransactions: string; allYears: string; byType: string; records: string; available: string; none: string; open: string; vsLastYear: string;
}> = {
  en: {
    metrics: { medianPrice: "Median price", medianPsf: "Median psf", volume: "Transactions (month)", yoy: "Change vs last year", count: "Transactions", avgPrice: "Average price", avgPsf: "Average psf", priceRange: "Price range" },
    allTransactions: "All transactions", allYears: "all years", byType: "By property type", records: "{n} records", available: "Records on file: {from} – {to}", none: "No transaction records match.", open: "Market intelligence", vsLastYear: "vs same month last year",
  },
  zh: {
    metrics: { medianPrice: "价格中位数", medianPsf: "每平方尺中位价", volume: "当月成交量", yoy: "同比变化", count: "成交记录", avgPrice: "平均价格", avgPsf: "平均每平方尺价", priceRange: "价格区间" },
    allTransactions: "全部成交", allYears: "所有年份", byType: "按房产类型", records: "{n} 条记录", available: "现有记录：{from} – {to}", none: "没有符合条件的成交记录。", open: "市场情报", vsLastYear: "与去年同月相比",
  },
  ms: {
    metrics: { medianPrice: "Harga median", medianPsf: "Psf median", volume: "Transaksi (bulan)", yoy: "Perubahan berbanding tahun lalu", count: "Transaksi", avgPrice: "Harga purata", avgPsf: "Psf purata", priceRange: "Julat harga" },
    allTransactions: "Semua transaksi", allYears: "semua tahun", byType: "Mengikut jenis hartanah", records: "{n} rekod", available: "Rekod tersedia: {from} – {to}", none: "Tiada rekod transaksi yang sepadan.", open: "Risikan pasaran", vsLastYear: "berbanding bulan sama tahun lalu",
  },
};

/** A tile's value as the site writes it. */
export function kpiValueText(item: Kpi): string {
  switch (item.metric) {
    case "medianPrice":
    case "avgPrice": return formatRM(item.value);
    case "medianPsf":
    case "avgPsf": return formatPsf(item.value);
    case "priceRange": return `${formatRM(item.value)} – ${formatRM(item.value2)}`;
    case "yoy": return `${item.value >= 0 ? "+" : ""}${item.value.toFixed(1)}%`;
    default: return item.value.toLocaleString("en-MY");
  }
}

/** The group's heading: "Cheras · Nov 2026" / "All transactions · 2025 · Condominium". */
export function groupHeading(group: KpiGroup, lang: ChatLanguage): string {
  const text = MARKET_KPIS_TEXT[lang];
  if (group.name) return [group.name, group.period ? formatPeriod(group.period) : null].filter(Boolean).join(" · ");
  return [text.allTransactions, group.year != null ? String(group.year) : text.allYears, group.propertyType ? labelize(group.propertyType) : null].filter(Boolean).join(" · ");
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const marketKpisSpec = defineComponent<MarketKpisProps, MarketKpisOptions>({
  id: "market-kpis",
  version: 1,
  title: { en: "Market figures", zh: "市场数据", ms: "Angka pasaran" },
  whenToUse: "Headline tiles: transactions_summary (default), or market_stats_get latest values of 1–4 areas/states/types (ask for it with view).",
  props: marketKpisProps,
  options: marketKpisOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    { tool: "transactions_summary", default: true, present: presentTransactions },
    { tool: "market_stats_get", present: presentMarket },
  ],
  actions: { open: { kind: "navigate" } },
  variants: {
    narrow: "2 tiles per row (smaller figures), groups stacked, by-type list below",
    regular: "2 tiles per row, groups stacked, by-type list below",
    wide: "4 tiles per row (Expand dialog)",
  },
  limits: { maxItems: MAX_GROUPS * KPI_METRICS.length, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const text = MARKET_KPIS_TEXT[lang];
    if (props.groups.length === 0 || (props.source === "transactions" && props.groups[0].kpis[0]?.value === 0)) return text.none;
    const lines = props.groups.flatMap((group) => [`${groupHeading(group, lang)}:`, ...group.kpis.map((item) => `- ${text.metrics[item.metric]}: ${kpiValueText(item)}`)]);
    const breakdown = props.breakdown?.length ? [`${text.byType}:`, ...props.breakdown.map((row) => `- ${row.label}: ${fillText(text.records, { n: row.count })}, ${formatRM(row.avgPrice)}`)] : [];
    return [...(props.title ? [props.title] : []), ...lines, ...breakdown].join("\n");
  },
  replay(props) {
    if (props.groups.length === 0) return "market figures: none";
    const parts = props.groups.map((group) => `${groupHeading(group, "en")}: ${group.kpis.map((item) => item.metric).join(", ")}`);
    return clip(`market figures — ${parts.join("; ")}`, GENUI_LIMITS.replayMaxChars);
  },
});
