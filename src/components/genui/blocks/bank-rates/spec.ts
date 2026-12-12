/**
 * bank-rates (GENUI-DESIGN.md §3.3): the home-loan products bank_rates_get returned, in the look of
 * the /banking comparison (Conventional / Islamic badges, rate p.a., margin, tenure), with tabs per
 * financing type, the lowest rate highlighted and a per-product "Calculate" that opens the loan
 * calculator prefilled with that rate (free, no AI); the tab, the open calculator and its inputs are
 * saved with the block (`state`), so a reload or an old chat shows them as left. Props come from the tool's
 * `loan_products` data (src/lib/ai/tools/executors/market-reads.ts); results without it (older
 * replies) are read from the tool's table ("Bank | Product | Type | Rate"). Pure: zod only.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

const MAX_ITEMS = 50;

export const LOAN_TYPES = ["CONVENTIONAL", "ISLAMIC"] as const;
export type LoanType = (typeof LOAN_TYPES)[number];
export const BANK_RATE_TABS = ["ALL", ...LOAN_TYPES] as const;
export type BankRateTab = (typeof BANK_RATE_TABS)[number];

const rateItem = z.object({
  /** LoanProduct id (absent when read from an older table) */
  id: z.string().optional(),
  bank: z.string().min(1).max(120),
  product: z.string().min(1).max(160),
  type: z.enum(LOAN_TYPES),
  rateFrom: z.number().nonnegative(),
  rateTo: z.number().nonnegative().nullable(),
  /** financing margin % */
  margin: z.number().optional(),
  /** years */
  maxTenure: z.number().optional(),
  lastVerified: z.string().nullable().optional(),
});
export type BankRateItem = z.infer<typeof rateItem>;

const bankRatesProps = z.object({
  /** sorted by rate, lowest first (as the tool returned them) */
  items: z.array(rateItem).max(MAX_ITEMS),
  /** all matching products (the items may be the first page) */
  total: z.number().int().nonnegative().optional(),
  banks: z.number().int().nonnegative().optional(),
  /** the call's filters */
  filterType: z.enum(LOAN_TYPES).optional(),
  filterBank: z.string().max(80).optional(),
  /** tab shown first (the model's option) */
  tab: z.enum(BANK_RATE_TABS).optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** skeleton while the tool runs */
  expected: z.number().int().positive().max(MAX_ITEMS).optional(),
});
export type BankRatesProps = z.infer<typeof bankRatesProps>;

const bankRatesOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** the tab shown first; must have products in this result */
  tab: z.enum(BANK_RATE_TABS).optional(),
});
export type BankRatesOptions = z.infer<typeof bankRatesOptions>;

/**
 * Saved view state: the tab, the product whose calculator is open ("" = closed; JSON has no
 * undefined to clear a key) and that calculator's inputs (`for` = the product they belong to).
 */
const loanInputs = z.strictObject({ for: z.string().max(200), price: z.number().nonnegative().max(1e9), downPct: z.number().min(0).max(100), rate: z.number().min(0).max(30), tenure: z.number().min(1).max(50) });
const bankRatesState = z.strictObject({ tab: z.enum(BANK_RATE_TABS).optional(), calc: z.string().max(200).optional(), inputs: loanInputs.optional() });
export type BankRatesState = z.infer<typeof bankRatesState>;

const toolRow = z.object({
  id: z.string().optional(),
  bank: z.string(),
  name: z.string(),
  type: z.string(),
  rateFrom: z.number(),
  rateTo: z.number().nullable().optional(),
  margin: z.number().optional(),
  maxTenure: z.number().optional(),
  lastVerified: z.string().nullable().optional(),
});
const toolData = z.object({
  kind: z.literal("loan_products"),
  rows: z.array(z.unknown()),
  total: z.number().optional(),
  banks: z.number().optional(),
  type: z.string().nullable().optional(),
  bank: z.string().nullable().optional(),
});

const loanType = (value: string): LoanType | null => {
  const code = value.trim().toUpperCase();
  return code === "CONVENTIONAL" || code === "ISLAMIC" ? code : null;
};

function dataItems(rows: unknown[]): BankRateItem[] {
  return rows.flatMap((raw) => {
    const row = toolRow.safeParse(raw);
    const type = row.success ? loanType(row.data.type) : null;
    if (!row.success || !type) return [];
    const item = rateItem.safeParse({
      ...(row.data.id ? { id: row.data.id } : {}),
      bank: row.data.bank,
      product: row.data.name,
      type,
      rateFrom: row.data.rateFrom,
      rateTo: row.data.rateTo ?? null,
      ...(row.data.margin !== undefined ? { margin: row.data.margin } : {}),
      ...(row.data.maxTenure !== undefined ? { maxTenure: row.data.maxTenure } : {}),
      ...(row.data.lastVerified !== undefined ? { lastVerified: row.data.lastVerified } : {}),
    });
    return item.success ? [item.data] : [];
  });
}

/** "3.70% – 4.10%" / "from 3.70%" / "3.70%" → the numbers the tool wrote. */
export function parseRateText(text: string): { rateFrom: number; rateTo: number | null } | null {
  const numbers = (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (numbers.length === 0 || numbers.length > 2) return null;
  return { rateFrom: numbers[0], rateTo: numbers[1] ?? null };
}

/** Results without `data` (replies stored before it existed): the table "Bank | Product | Type | Rate". */
function tableItems(table: { columns: string[]; rows: (string | number)[][] }): BankRateItem[] | null {
  const column = (name: string) => table.columns.findIndex((title) => title.toLowerCase() === name);
  const [bank, product, type, rate] = ["bank", "product", "type", "rate"].map(column);
  if ([bank, product, type, rate].some((index) => index < 0)) return null;
  return table.rows.flatMap((row) => {
    const rates = parseRateText(String(row[rate] ?? ""));
    const code = loanType(String(row[type] ?? ""));
    if (!rates || !code) return [];
    const item = rateItem.safeParse({ bank: String(row[bank]), product: String(row[product]), type: code, ...rates });
    return item.success ? [item.data] : [];
  });
}

/** The result's products, from `data` when present, else from the table; null = not a rates result. */
export function resultItems(input: PresentInput): { items: BankRateItem[]; data?: z.infer<typeof toolData> } | null {
  const data = toolData.safeParse(input.result?.data);
  if (data.success) return { items: dataItems(data.data.rows), data: data.data };
  const table = input.result?.table;
  if (table && Array.isArray(table.columns) && Array.isArray(table.rows)) {
    const items = tableItems(table);
    return items ? { items } : null;
  }
  // "No active loan products …": the tool sends neither data rows nor a table
  return input.result && !input.result.data && !input.result.table ? { items: [] } : null;
}

export const typeOfTab = (tab: BankRateTab): LoanType | null => (tab === "ALL" ? null : tab);

export function itemsOfTab(items: BankRateItem[], tab: BankRateTab): BankRateItem[] {
  const type = typeOfTab(tab);
  return type ? items.filter((item) => item.type === type) : items;
}

/** The lowest starting rate among these products (the highlighted rows). */
export function lowestRate(items: BankRateItem[]): number | null {
  return items.length ? Math.min(...items.map((item) => item.rateFrom)) : null;
}

function presentRates(input: PresentInput, options: BankRatesOptions): PresentResult<BankRatesProps> {
  const found = resultItems(input);
  if (!found) return null;
  const items = found.items.slice(0, MAX_ITEMS);
  const filterType = found.data?.type ? loanType(found.data.type) : typeof input.args.type === "string" ? loanType(input.args.type) : null;
  const filterBank = found.data?.bank ?? (typeof input.args.bank === "string" ? input.args.bank : null);
  const props: BankRatesProps = {
    items,
    ...(found.data?.total !== undefined ? { total: found.data.total } : {}),
    ...(found.data?.banks !== undefined ? { banks: found.data.banks } : {}),
    ...(filterType ? { filterType } : {}),
    ...(filterBank ? { filterBank: filterBank.slice(0, 80) } : {}),
    ...(options.tab ? { tab: options.tab } : {}),
    ...(options.title ? { title: options.title } : {}),
  };
  return { props, empty: items.length === 0 };
}

/** The first tab the model asks for must have products in this result. */
function tabInResult(input: PresentInput, options: BankRatesOptions): boolean {
  if (!options.tab) return true;
  const found = resultItems(input);
  return !!found && itemsOfTab(found.items, options.tab).length > 0;
}

export function rateText(item: Pick<BankRateItem, "rateFrom" | "rateTo">): string {
  return item.rateTo !== null && Math.abs(item.rateTo - item.rateFrom) > 0.001 ? `${item.rateFrom.toFixed(2)}% – ${item.rateTo.toFixed(2)}%` : `${item.rateFrom.toFixed(2)}%`;
}

type BankRatesText = {
  count: string; countOfTotal: string; none: string; tabs: Record<BankRateTab, string>; types: Record<LoanType, string>;
  bank: string; product: string; type: string; rate: string; margin: string; tenure: string; years: string;
  lowest: string; calculate: string; hideCalculator: string; calculatorFor: string; showAll: string; showFewer: string; compareAll: string; lowestLine: string;
};

/** Chrome text of the view and the fallback, per reader language (bank and product names stay as the tool wrote them). */
export const BANK_RATES_TEXT: Record<ChatLanguage, BankRatesText> = {
  en: {
    count: "{n} product(s)", countOfTotal: "{n} of {total} products", none: "No active home-loan products found.",
    tabs: { ALL: "All", CONVENTIONAL: "Conventional", ISLAMIC: "Islamic" }, types: { CONVENTIONAL: "Conventional", ISLAMIC: "Islamic" },
    bank: "Bank", product: "Product", type: "Type", rate: "Rate p.a.", margin: "Margin", tenure: "Max tenure", years: "{n} yrs",
    lowest: "Lowest", calculate: "Calculate", hideCalculator: "Hide calculator", calculatorFor: "Monthly payment at {rate}% — {name}",
    showAll: "Show all {n}", showFewer: "Show fewer", compareAll: "Compare on the banking page", lowestLine: "Lowest: {names} at {rate}%.",
  },
  zh: {
    count: "{n} 个产品", countOfTotal: "共 {total} 个产品，显示 {n} 个", none: "没有找到有效的房贷产品。",
    tabs: { ALL: "全部", CONVENTIONAL: "传统贷款", ISLAMIC: "伊斯兰融资" }, types: { CONVENTIONAL: "传统贷款", ISLAMIC: "伊斯兰融资" },
    bank: "银行", product: "产品", type: "类型", rate: "年利率", margin: "贷款成数", tenure: "最长年限", years: "{n} 年",
    lowest: "最低", calculate: "计算月供", hideCalculator: "收起计算器", calculatorFor: "按 {rate}% 计算月供——{name}",
    showAll: "显示全部 {n} 个", showFewer: "收起", compareAll: "在银行比较页查看", lowestLine: "最低：{names}，{rate}%。",
  },
  ms: {
    count: "{n} produk", countOfTotal: "{n} daripada {total} produk", none: "Tiada produk pinjaman perumahan aktif ditemui.",
    tabs: { ALL: "Semua", CONVENTIONAL: "Konvensional", ISLAMIC: "Islamik" }, types: { CONVENTIONAL: "Konvensional", ISLAMIC: "Islamik" },
    bank: "Bank", product: "Produk", type: "Jenis", rate: "Kadar setahun", margin: "Margin", tenure: "Tempoh maks.", years: "{n} thn",
    lowest: "Terendah", calculate: "Kira", hideCalculator: "Tutup kalkulator", calculatorFor: "Bayaran bulanan pada {rate}% — {name}",
    showAll: "Tunjuk semua {n}", showFewer: "Tunjuk kurang", compareAll: "Banding di halaman perbankan", lowestLine: "Terendah: {names} pada {rate}%.",
  },
};

export function productCountText(props: Pick<BankRatesProps, "items" | "total">, lang: ChatLanguage): string {
  const text = BANK_RATES_TEXT[lang];
  const n = props.items.length;
  return props.total !== undefined && props.total > n ? fillText(text.countOfTotal, { n, total: props.total }) : fillText(text.count, { n });
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const bankRatesSpec = defineComponent<BankRatesProps, BankRatesOptions, BankRatesState>({
  id: "bank-rates",
  version: 1,
  title: { en: "Home-loan rates", zh: "房贷利率", ms: "Kadar pinjaman perumahan" },
  whenToUse: "Home-loan products from bank_rates_get with Conventional / Islamic tabs and the lowest rate marked; options.tab picks the first tab.",
  props: bankRatesProps,
  options: bankRatesOptions,
  state: bankRatesState,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    {
      tool: "bank_rates_get",
      default: true,
      skeleton: (args) => ({ expected: Math.min(8, Math.max(1, typeof args.limit === "number" && Number.isFinite(args.limit) ? Math.round(args.limit) : 6)) }),
      checkOptions: tabInResult,
      present: presentRates,
    },
  ],
  actions: {
    tab: { kind: "state", persist: true },
    calculate: { kind: "state", persist: true },
    inputs: { kind: "state", persist: true },
    open: { kind: "navigate" },
  },
  variants: {
    narrow: "one row per product as a stacked list (bank, product, type, rate); lowest rate marked; first 6, \"Show all n\"",
    regular: "table Bank / Product / Type / Rate p.a. with a Calculate button per row; first 8, \"Show all n\"",
    wide: "table with margin and max tenure columns, every row (Expand dialog); the calculator opens below the table",
  },
  limits: { maxItems: MAX_ITEMS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const text = BANK_RATES_TEXT[lang];
    if (props.items.length === 0) return text.none;
    const low = lowestRate(props.items)!;
    const names = props.items.filter((item) => item.rateFrom === low).map((item) => `${item.bank} ${item.product}`).join(", ");
    const lines = props.items.map((item, index) => `${index + 1}. ${item.bank} — ${item.product} (${text.types[item.type]}): ${rateText(item)}${item.margin !== undefined ? ` · ${item.margin}%` : ""}${item.maxTenure !== undefined ? ` · ${fillText(text.years, { n: item.maxTenure })}` : ""}`);
    return [`${props.title ? `${props.title} — ` : ""}${productCountText(props, lang)}. ${fillText(text.lowestLine, { names, rate: low.toFixed(2) })}`, ...lines].join("\n");
  },
  replay(props, state) {
    if (props.items.length === 0) return "home-loan rates: none";
    const low = lowestRate(props.items)!;
    const filters = [props.filterType?.toLowerCase(), props.filterBank].filter(Boolean).join(", ");
    const tab = state?.tab && state.tab !== "ALL" ? `, tab ${state.tab.toLowerCase()}` : "";
    return clip(`${props.items.length}${props.total && props.total > props.items.length ? ` of ${props.total}` : ""} home-loan products${filters ? ` (${filters})` : ""}, lowest ${low.toFixed(2)}%${tab}`, GENUI_LIMITS.replayMaxChars);
  },
  merge(current, incoming) {
    // a second look-up (another bank or type) adds its products; the list stays sorted by rate
    const key = (item: BankRateItem) => item.id ?? `${item.bank}|${item.product}`;
    const seen = new Set(current.items.map(key));
    const items = [...current.items, ...incoming.items.filter((item) => !seen.has(key(item)))]
      .sort((a, b) => a.rateFrom - b.rateFrom || (a.rateTo ?? a.rateFrom) - (b.rateTo ?? b.rateFrom))
      .slice(0, MAX_ITEMS);
    return { items, ...(current.title ? { title: current.title } : {}), ...(current.tab ? { tab: current.tab } : {}) };
  },
});
