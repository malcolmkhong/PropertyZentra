/**
 * data-table (GENUI-DESIGN.md §3.3): the generic table of any tool result that has a `table` and no
 * more specific component — the table the dock has always shown under a reply. It binds the
 * wildcard source (ANY_TOOL "*" of types.ts): present.ts picks it for every EXECUTED step with a
 * non-empty table, and for any tool when the model asks for `view: {component: "data-table"}`.
 * Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { enumCodeLabel } from "@/lib/core/format";
import { ANY_TOOL, defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

const MAX_ROWS = 50;
const MAX_COLUMNS = 12;
const MAX_CELL_CHARS = 200;

const cell = z.union([z.string().max(MAX_CELL_CHARS), z.number()]);

const dataTableProps = z.object({
  columns: z.array(z.string().max(MAX_CELL_CHARS)).min(1).max(MAX_COLUMNS),
  rows: z.array(z.array(cell)).max(MAX_ROWS),
  /** rows of the tool's table (the block keeps the first MAX_ROWS) */
  totalRows: z.number().int().nonnegative().optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** skeleton while the tool runs */
  expected: z.number().int().positive().optional(),
});
export type DataTableProps = z.infer<typeof dataTableProps>;

const dataTableOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** a subset of the result's columns, in this order */
  columns: z.array(z.string()).min(1).max(MAX_COLUMNS).optional(),
});
export type DataTableOptions = z.infer<typeof dataTableOptions>;

/** Client-side sort of the view (not persisted). */
export type DataTableState = { sort?: { column: number; descending: boolean } };

const clipCell = (value: string | number) => (typeof value === "string" && value.length > MAX_CELL_CHARS ? `${value.slice(0, MAX_CELL_CHARS - 1)}…` : value);

/** Codes some tools still write in a cell (alert condition, on / off states), as people read them. */
const CELL_WORDS: Record<string, string> = {
  BELOW: "Below", ABOVE: "Above", active: "Active", inactive: "Inactive", paused: "Paused", true: "Yes", false: "No",
};

/** A cell that is a whole code shows its label ("SEMI_DETACHED" → "Semi-Detached", "BELOW" → "Below", "active" → "Active"); other text and numbers stay. */
export function cellLabel(value: string | number): string | number {
  if (typeof value !== "string") return value;
  const code = value.trim();
  if (Object.hasOwn(CELL_WORDS, code)) return CELL_WORDS[code];
  return /^[A-Z][A-Z0-9_]*$/.test(code) ? enumCodeLabel(code) : value;
}

function presentTable(input: PresentInput, options: DataTableOptions): PresentResult<DataTableProps> {
  const table = input.result?.table;
  if (!table || !Array.isArray(table.columns) || !Array.isArray(table.rows) || table.columns.length === 0) return null;
  const picked = options.columns ? options.columns.map((name) => table.columns.indexOf(name)) : table.columns.map((_, index) => index);
  if (picked.some((index) => index < 0)) return null;
  const columns = picked.slice(0, MAX_COLUMNS);
  const rows = table.rows.slice(0, MAX_ROWS).map((row) => columns.map((index) => clipCell(cellLabel(row[index] ?? ""))));
  const props: DataTableProps = {
    columns: columns.map((index) => String(clipCell(table.columns[index]))),
    rows,
    ...(table.rows.length > rows.length ? { totalRows: table.rows.length } : {}),
    ...(options.title ? { title: options.title } : {}),
  };
  return { props, empty: rows.length === 0 };
}

/** Requested columns must be columns of this result. */
function columnsInResult(input: PresentInput, options: DataTableOptions): boolean {
  const columns = input.result?.table?.columns ?? [];
  return !options.columns || options.columns.every((name) => columns.includes(name));
}

export const DATA_TABLE_TEXT: Record<ChatLanguage, { rows: string; rowsOfTotal: string; showAll: string; showFewer: string; sortBy: string; empty: string }> = {
  en: { rows: "{n} row(s)", rowsOfTotal: "{n} of {total} rows", showAll: "Show all {n} rows", showFewer: "Show fewer", sortBy: "Sort by {column}", empty: "No rows." },
  zh: { rows: "{n} 行", rowsOfTotal: "共 {total} 行，显示 {n} 行", showAll: "显示全部 {n} 行", showFewer: "收起", sortBy: "按{column}排序", empty: "没有数据。" },
  ms: { rows: "{n} baris", rowsOfTotal: "{n} daripada {total} baris", showAll: "Tunjuk semua {n} baris", showFewer: "Tunjuk kurang", sortBy: "Isih ikut {column}", empty: "Tiada baris." },
};

export function rowCountText(props: Pick<DataTableProps, "rows" | "totalRows">, lang: ChatLanguage): string {
  const text = DATA_TABLE_TEXT[lang];
  return props.totalRows ? fillText(text.rowsOfTotal, { n: props.rows.length, total: props.totalRows }) : fillText(text.rows, { n: props.rows.length });
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const dataTableSpec = defineComponent<DataTableProps, DataTableOptions, DataTableState>({
  id: "data-table",
  version: 1,
  title: { en: "Table", zh: "表格", ms: "Jadual" },
  whenToUse: "Any result with a table (the default when no other component fits); options.columns picks and orders columns of that result.",
  props: dataTableProps,
  options: dataTableOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: ANY_TOOL, checkOptions: columnsInResult, present: presentTable }],
  actions: { sort: { kind: "state", persist: false } },
  variants: {
    narrow: "the table scrolls sideways inside its frame (shaded edge), first 10 rows",
    regular: "full-width table, first 10 rows, \"Show all n rows\"",
    wide: "full-width table with every row (Expand dialog)",
  },
  limits: { maxItems: MAX_ROWS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    if (props.rows.length === 0) return DATA_TABLE_TEXT[lang].empty;
    const head = `${props.title ? `${props.title} — ` : ""}${rowCountText(props, lang)}`;
    return [head, props.columns.join(" | "), ...props.rows.slice(0, 20).map((row) => row.join(" | "))].join("\n");
  },
  replay(props) {
    return clip(`table ${props.columns.join(" | ")} (${props.totalRows ?? props.rows.length} rows)`, GENUI_LIMITS.replayMaxChars);
  },
  merge(current, incoming) {
    // rows of the same shape are appended (a second look-up "into" the same table); another shape keeps the first table
    if (current.columns.join("\u0000") !== incoming.columns.join("\u0000")) return current;
    const rows = [...current.rows, ...incoming.rows].slice(0, MAX_ROWS);
    const total = (current.totalRows ?? current.rows.length) + (incoming.totalRows ?? incoming.rows.length);
    return { columns: current.columns, rows, ...(total > rows.length ? { totalRows: total } : {}), ...(current.title ? { title: current.title } : {}) };
  },
});
