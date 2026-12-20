"use client";

/**
 * data-table view: the dock's tool table (formerly ToolTable in src/components/chat/tool-results.tsx)
 * — enum codes shown with their labels, the first 10 rows, sideways scroll with a shaded edge
 * (ScrollHint). New blocks add sorting by a column header (client only) and "Show all n rows";
 * an old reply (legacy block) shows exactly the table it always had.
 */
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { AnimatedNumber } from "@/components/chat/animated-number";
import { ScrollHint } from "@/components/chat/scroll-hint";
import { fillText } from "@/lib/chat/chat-i18n";
import { enumCodeLabel } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { DATA_TABLE_TEXT, rowCountText, type DataTableProps, type DataTableState } from "./spec";

const FIRST_ROWS = 10;

type Cell = string | number;
type Sort = NonNullable<DataTableState["sort"]>;

const cellText = (cell: Cell) => (typeof cell === "string" ? enumCodeLabel(cell) : String(cell));

/** A number inside a formatted cell ("RM 1,200,000", "4.15%", "1,216 sqft"); null for text. */
function cellNumber(cell: Cell): number | null {
  if (typeof cell === "number") return cell;
  const match = /^[^\d-]{0,4}(-?\d[\d,]*(?:\.\d+)?)/.exec(cell.trim());
  return match ? Number(match[1].replace(/,/g, "")) : null;
}

function compareCells(a: Cell, b: Cell): number {
  const x = cellNumber(a);
  const y = cellNumber(b);
  if (x !== null && y !== null) return x - y;
  return cellText(a).localeCompare(cellText(b));
}

function sortedRows(rows: Cell[][], sort: Sort | undefined): Cell[][] {
  if (!sort) return rows;
  const sorted = [...rows].sort((a, b) => compareCells(a[sort.column] ?? "", b[sort.column] ?? ""));
  return sort.descending ? sorted.reverse() : sorted;
}

function TableFrame({ children }: { children: React.ReactNode }) {
  return (
    <ScrollHint className="w-full">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-xs">{children}</table>
      </div>
    </ScrollHint>
  );
}

const HEAD_CELL = "whitespace-nowrap px-2.5 py-1.5 text-left font-medium text-muted-foreground";

function Rows({ rows, animate = false }: { rows: Cell[][]; animate?: boolean }) {
  return (
    <tbody>
      {rows.map((row, rowIndex) => (
        <tr key={rowIndex} className="border-b last:border-0">
          {row.map((cell, cellIndex) => (
            <td key={cellIndex} className="px-2.5 py-1.5">
              {animate && typeof cell === "number" ? <AnimatedNumber value={cell} active={animate} /> : cellText(cell)}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

/** The table exactly as old replies showed it. */
function LegacyTable({ props }: { props: DataTableProps }) {
  if (props.rows.length === 0) return null;
  return (
    <TableFrame>
      <thead>
        <tr className="border-b bg-muted/50">
          {props.columns.map((column) => <th key={column} className={HEAD_CELL}>{column}</th>)}
        </tr>
      </thead>
      <Rows rows={props.rows.slice(0, FIRST_ROWS)} />
    </TableFrame>
  );
}

export function View({ block, props, lang, expanded, readOnly }: BlockViewProps<DataTableProps, DataTableState>) {
  const [sort, setSort] = useState<Sort | undefined>(undefined);
  const [showAll, setShowAll] = useState(false);
  const rows = useMemo(() => sortedRows(props.rows, sort), [props.rows, sort]);
  const text = DATA_TABLE_TEXT[lang];
  if (block.legacy) return <LegacyTable props={props} />;
  if (props.rows.length === 0) return <p className="text-xs text-muted-foreground">{text.empty}</p>;

  const all = expanded || showAll;
  const toggleSort = (column: number) =>
    setSort((current) => (current?.column !== column ? { column, descending: false } : current.descending ? undefined : { column, descending: true }));

  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-1", !props.title && "max-sm:pt-10")}>
      {props.title && <p className="pr-9 text-xs font-medium max-sm:pr-12">{props.title}</p>}
      <TableFrame>
        <thead>
          <tr className="border-b bg-muted/50">
            {props.columns.map((column, index) => {
              const active = sort?.column === index;
              return (
                <th key={`${column}-${index}`} className={HEAD_CELL} aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}>
                  <button
                    type="button"
                    onClick={() => toggleSort(index)}
                    title={fillText(text.sortBy, { column })}
                    className="inline-flex items-center gap-0.5 hover:text-foreground max-sm:min-h-8"
                  >
                    {column}
                    {active && (sort.descending ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />)}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <Rows rows={all ? rows : rows.slice(0, FIRST_ROWS)} animate={readOnly} />
      </TableFrame>
      {(props.rows.length > FIRST_ROWS || props.totalRows) && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span>{rowCountText(props, lang)}</span>
          {!expanded && props.rows.length > FIRST_ROWS && (
            <button type="button" onClick={() => setShowAll((current) => !current)} className="h-7 rounded-md px-1.5 font-medium text-bronze-dark hover:bg-muted max-sm:h-11">
              {showAll ? text.showFewer : fillText(text.showAll, { n: props.rows.length })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Skeleton({ props }: BlockSkeletonProps<DataTableProps>) {
  const rows = Math.min(props.expected ?? 4, FIRST_ROWS);
  return (
    <div aria-busy className="w-full overflow-hidden rounded-lg border">
      <div className="h-7 animate-pulse bg-muted/60" />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex gap-3 border-t px-2.5 py-2">
          <div className="h-3 w-2/5 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/5 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/5 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
