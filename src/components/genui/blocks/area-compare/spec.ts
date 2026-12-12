/**
 * area-compare (GENUI-DESIGN.md §3.3): areas side by side in the site's sortable AreaTable
 * (src/components/public/area-table.tsx, also on /market-intelligence) — areas_list (active
 * listings, median price / psf, rental yield, growth) and, when the model asks for it, the latest
 * market_stats_get values of the areas in that result (median price / psf, volume, change vs last
 * year). `options.areas` keeps only the areas the user asked about (all must be in the result).
 * Props come only from the tools' raw `data`. Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { formatPeriod, formatPsf, formatRM } from "@/lib/core/format";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";
import { marketRows } from "../market-trend/spec";

const MAX_ROWS = 60;

/** Same keys as AreaTable's columns (src/components/public/area-table.tsx). */
export const AREA_COLUMNS = ["price", "psf", "volume", "yoy", "listings", "rentalYield"] as const;
export type AreaColumn = (typeof AREA_COLUMNS)[number];

const areaRow = z.object({
  slug: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  state: z.string().max(80),
  price: z.number().nullable(),
  psf: z.number().nullable(),
  volume: z.number().nullable().optional(),
  yoy: z.number().nullable().optional(),
  listings: z.number().nullable().optional(),
  rentalYield: z.number().nullable().optional(),
});
export type AreaCompareRow = z.infer<typeof areaRow>;

const areaCompareProps = z.object({
  /** coverage areas (areas_list) or the latest market statistics of areas (market_stats_get) */
  source: z.enum(["areas", "market"]),
  rows: z.array(areaRow).max(MAX_ROWS),
  columns: z.array(z.enum(AREA_COLUMNS)).min(1).max(AREA_COLUMNS.length),
  /** first sort (highest first); absent = the tool's own order */
  sort: z.enum(AREA_COLUMNS).optional(),
  /** market statistics: the period every row is from */
  period: z.string().max(10).optional(),
  /** all areas of the query (the rows may be the first ones) */
  total: z.number().int().nonnegative().optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  link: z.string().optional(),
  expected: z.number().int().positive().max(MAX_ROWS).optional(),
});
export type AreaCompareProps = z.infer<typeof areaCompareProps>;

/** Most areas the model may pick out of a result (`options.areas`). */
const MAX_PICKED_AREAS = 12;

const areaCompareOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** a column of this result to sort by first */
  sort: z.enum(AREA_COLUMNS).optional(),
  /** only these areas of the result (names or slugs, in this order); absent = every area */
  areas: z.array(z.string().min(1).max(80)).min(1).max(MAX_PICKED_AREAS).optional(),
});
export type AreaCompareOptions = z.infer<typeof areaCompareOptions>;

const areaKey = (text: string) => text.trim().toLowerCase();

/** The row of one requested area (by slug or name, any case), or undefined. */
function findArea(rows: readonly AreaCompareRow[], wanted: string): AreaCompareRow | undefined {
  const key = areaKey(wanted);
  return rows.find((row) => areaKey(row.slug) === key || areaKey(row.name) === key);
}

/** The rows of the requested areas in the requested order (each once); every row without `areas`. */
export function pickAreas(rows: AreaCompareRow[], areas: readonly string[] | undefined): AreaCompareRow[] {
  if (!areas?.length) return rows;
  const picked = areas.flatMap((wanted) => findArea(rows, wanted) ?? []);
  return [...new Map(picked.map((row) => [row.slug, row])).values()];
}

const areasData = z.object({
  kind: z.literal("areas"),
  sort: z.string().optional(),
  total: z.number().optional(),
  rows: z.array(z.unknown()),
});
const areaDataRow = z.object({
  slug: z.string(), name: z.string(), state: z.string(), activeListings: z.number(),
  medianPrice: z.number().nullable(), medianPsf: z.number().nullable(), rentalYield: z.number().nullable(),
  yoyGrowth: z.number().nullable().optional(), volume12m: z.number().nullable().optional(),
});

/** areas_list sort → the column it sorted by (NAME keeps the tool's order). */
const AREAS_SORT: Record<string, AreaColumn> = { LISTINGS: "listings", MEDIAN_PRICE: "price", MEDIAN_PSF: "psf", YIELD: "rentalYield" };
/** market_stats_get sort → column. */
const MARKET_SORT: Record<string, AreaColumn> = { MEDIAN_DESC: "price", MEDIAN_ASC: "price", PSF_DESC: "psf", PSF_ASC: "psf", VOLUME_DESC: "volume" };

const extras = (input: PresentInput, options: AreaCompareOptions) => ({
  ...(options.title ? { title: options.title } : {}),
  ...(input.result?.link ? { link: input.result.link } : {}),
});

function presentAreas(input: PresentInput, options: AreaCompareOptions): PresentResult<AreaCompareProps> {
  const data = areasData.safeParse(input.result?.data);
  if (!data.success) return null;
  const all: AreaCompareRow[] = data.data.rows.flatMap((raw) => {
    const row = areaDataRow.safeParse(raw);
    if (!row.success) return [];
    const area = row.data;
    return [{ slug: area.slug, name: area.name, state: area.state, price: area.medianPrice, psf: area.medianPsf, listings: area.activeListings, rentalYield: area.rentalYield, ...(area.yoyGrowth !== undefined ? { yoy: area.yoyGrowth } : {}) }];
  });
  const rows = pickAreas(all, options.areas).slice(0, MAX_ROWS);
  const columns: AreaColumn[] = ["listings", "price", "psf", "rentalYield", ...(rows.some((row) => row.yoy != null) ? (["yoy"] as const) : [])];
  // picked areas keep the order they were asked in unless a sort is asked for too
  const sort = options.sort ?? (options.areas ? undefined : AREAS_SORT[data.data.sort ?? "LISTINGS"]);
  const props: AreaCompareProps = {
    source: "areas",
    rows,
    columns,
    ...(sort && columns.includes(sort) ? { sort } : {}),
    ...(data.data.total !== undefined && !options.areas ? { total: data.data.total } : {}),
    ...extras(input, options),
  };
  return { props, empty: rows.length === 0 };
}

/** The newest row of every area in a market_stats_get result; null when it has no area rows. */
function presentMarketAreas(input: PresentInput, options: AreaCompareOptions): PresentResult<AreaCompareProps> {
  const all = marketRows(input.result?.data);
  if (!all) return null;
  const columns: AreaColumn[] = ["price", "psf", "volume", "yoy"];
  if (all.length === 0) return { props: { source: "market", rows: [], columns, ...extras(input, options) }, empty: true };
  const sortCode = (input.result?.data as { sort?: string }).sort ?? "";
  const latest = new Map<string, (typeof all)[number]>();
  for (const row of all) {
    if (row.scope !== "AREA") continue;
    const current = latest.get(row.scopeValue);
    if (!current || row.period > current.period) latest.set(row.scopeValue, row);
  }
  if (latest.size === 0) return null;
  const areaRows: AreaCompareRow[] = [...latest.values()].map((row) => ({
    slug: row.scopeValue, name: row.name, state: row.state ?? "", price: row.medianPrice, psf: row.medianPsf, volume: row.volume, yoy: row.yoy ?? null,
  }));
  const rows = pickAreas(areaRows, options.areas).slice(0, MAX_ROWS);
  const periods = new Set(rows.map((row) => latest.get(row.slug)?.period));
  const period = periods.size === 1 ? [...periods][0] : undefined;
  const sort = options.sort ?? (options.areas ? undefined : MARKET_SORT[sortCode] ?? "psf");
  return {
    props: {
      source: "market",
      rows,
      columns,
      ...(sort && columns.includes(sort) ? { sort } : {}),
      ...(period ? { period } : {}),
      ...extras(input, options),
    },
  };
}

/** A requested sort must be one of the columns this result is shown with; requested areas must all be rows of it. */
function optionsInResult(present: (input: PresentInput, options: AreaCompareOptions) => PresentResult<AreaCompareProps>) {
  return (input: PresentInput, options: AreaCompareOptions) => {
    if (!options.sort && !options.areas?.length) return true;
    const out = present(input, {});
    if (!out) return false;
    if (options.sort && !out.props.columns.includes(options.sort)) return false;
    return (options.areas ?? []).every((wanted) => findArea(out.props.rows, wanted) !== undefined);
  };
}

export const AREA_COMPARE_TEXT: Record<ChatLanguage, {
  columns: Record<AreaColumn | "area", string>;
  areas: string; areasOfTotal: string; latest: string; sortBy: string; none: string; listingsIn: string; note: string; open: string;
}> = {
  en: {
    columns: { area: "Area", price: "Median price", psf: "Median psf", volume: "Volume (month)", yoy: "Vs last year", listings: "Active listings", rentalYield: "Rental yield" },
    areas: "{n} area(s)", areasOfTotal: "{n} of {total} areas", latest: "latest period ({period})", sortBy: "Sort by {column}", none: "No areas found.", listingsIn: "Listings in {area}", note: "Tap a column header to sort.", open: "All areas",
  },
  zh: {
    columns: { area: "地区", price: "价格中位数", psf: "每平方尺中位价", volume: "当月成交量", yoy: "同比", listings: "在售房源", rentalYield: "租金回报率" },
    areas: "{n} 个地区", areasOfTotal: "共 {total} 个地区，显示 {n} 个", latest: "最新一期（{period}）", sortBy: "按{column}排序", none: "没有找到地区。", listingsIn: "{area}的房源", note: "点击列标题排序。", open: "所有地区",
  },
  ms: {
    columns: { area: "Kawasan", price: "Harga median", psf: "Psf median", volume: "Jumlah (bulan)", yoy: "Berbanding tahun lalu", listings: "Hartanah aktif", rentalYield: "Hasil sewa" },
    areas: "{n} kawasan", areasOfTotal: "{n} daripada {total} kawasan", latest: "tempoh terkini ({period})", sortBy: "Isih ikut {column}", none: "Tiada kawasan ditemui.", listingsIn: "Hartanah di {area}", note: "Ketik tajuk lajur untuk mengisih.", open: "Semua kawasan",
  },
};

/** "16 areas" / "5 of 16 areas" (+ the period of market statistics). */
export function areaCountText(props: Pick<AreaCompareProps, "rows" | "total" | "period">, lang: ChatLanguage): string {
  const text = AREA_COMPARE_TEXT[lang];
  const n = props.rows.length;
  const count = props.total !== undefined && props.total > n ? fillText(text.areasOfTotal, { n, total: props.total }) : fillText(text.areas, { n });
  return props.period ? `${count} · ${fillText(text.latest, { period: formatPeriod(props.period) })}` : count;
}

function cellText(column: AreaColumn, row: AreaCompareRow): string {
  const value = row[column];
  if (value == null) return "—";
  if (column === "price") return formatRM(value);
  if (column === "psf") return formatPsf(value);
  if (column === "yoy") return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
  if (column === "rentalYield") return `${value.toFixed(1)}%`;
  return value.toLocaleString("en-MY");
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const areaCompareSpec = defineComponent<AreaCompareProps, AreaCompareOptions>({
  id: "area-compare",
  version: 1,
  title: { en: "Areas", zh: "地区比较", ms: "Kawasan" },
  whenToUse: "Areas side by side: areas_list (default) or market_stats_get latest AREA rows; options.areas [names] keeps only the asked areas; sortable.",
  props: areaCompareProps,
  options: areaCompareOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    { tool: "areas_list", default: true, skeleton: (_args, options) => ({ expected: options.areas?.length ?? 6 }), checkOptions: optionsInResult(presentAreas), present: presentAreas },
    { tool: "market_stats_get", checkOptions: optionsInResult(presentMarketAreas), present: presentMarketAreas },
  ],
  actions: {
    open: { kind: "navigate" },
    listings: { kind: "prompt", template: { en: "Show listings in {area}", zh: "显示{area}的在售房源", ms: "Tunjuk hartanah di {area}" } },
  },
  variants: {
    narrow: "the table scrolls sideways inside its frame, area names link to the area pages, 384 px tall with its own scroll",
    regular: "full-width table, 384 px tall with its own scroll, \"Listings in …\" chips for the first areas",
    wide: "full table without a height cap (Expand dialog)",
  },
  limits: { maxItems: MAX_ROWS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const text = AREA_COMPARE_TEXT[lang];
    if (props.rows.length === 0) return text.none;
    const head = `${props.title ? `${props.title} — ` : ""}${areaCountText(props, lang)}`;
    const lines = props.rows.map((row, index) => `${index + 1}. ${row.name}${row.state ? ` (${row.state})` : ""}: ${props.columns.map((column) => `${text.columns[column]} ${cellText(column, row)}`).join(", ")} · /areas/${row.slug}`);
    return [head, ...lines].join("\n");
  },
  replay(props) {
    if (props.rows.length === 0) return "areas: none";
    const head = `${props.rows.length}${props.total !== undefined && props.total > props.rows.length ? ` of ${props.total}` : ""} areas (${props.columns.join(", ")}${props.sort ? `; sorted ${props.sort}` : ""})`;
    return clip(`${head}: ${props.rows.map((row) => row.name).join(", ")}`, GENUI_LIMITS.replayMaxChars);
  },
  // two area look-ups of the same tool in one turn (Selangor, then Penang) become one comparison
  autoMerge: true,
  merge(current, incoming) {
    // the same kind of rows only (one table shape); new areas are appended once. Another source
    // cannot merge: mergeProps (src/lib/genui/present.ts) turns the throw into "separate block".
    if (current.source !== incoming.source) throw new Error("area-compare merges rows of the same tool only");
    const seen = new Set(current.rows.map((row) => row.slug));
    const rows = [...current.rows, ...incoming.rows.filter((row) => !seen.has(row.slug))].slice(0, MAX_ROWS);
    const columns = [...new Set([...current.columns, ...incoming.columns])];
    return {
      source: current.source,
      rows,
      columns,
      ...(current.sort ? { sort: current.sort } : {}),
      ...(current.period && current.period === incoming.period ? { period: current.period } : {}),
      ...(current.title ? { title: current.title } : {}),
      ...(current.link ? { link: current.link } : {}),
    };
  },
});
