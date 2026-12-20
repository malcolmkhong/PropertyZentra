"use client";

/**
 * Sortable area table: the market intelligence page's area analytics (latest reported period per
 * area) and the assistants' `area-compare` block (src/components/genui/blocks/area-compare). The
 * page uses the defaults; the block picks its columns, labels (reader language), first sort, links
 * to the area pages and its own note.
 */
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPsfShort, formatRM } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import { CHANGE_VS_YEAR_AGO_NOTE, formatChangeVsYearAgo } from "./market-change";

export type AreaRow = {
  slug: string;
  name: string;
  state: string;
  price: number | null;
  psf: number | null;
  /** transactions in the period */
  volume?: number | null;
  /** % change vs the same month a year earlier */
  yoy?: number | null;
  /** active listings */
  listings?: number | null;
  /** gross rental yield % */
  rentalYield?: number | null;
};

export type AreaColumnKey = "price" | "psf" | "volume" | "yoy" | "listings" | "rentalYield";

/** The page's header labels (English); the block passes its reader's language. */
export const AREA_TABLE_LABELS: Record<AreaColumnKey | "area", string> = {
  area: "Area",
  price: "Median price",
  psf: "Median psf",
  volume: "Volume (month)",
  yoy: "Vs last year",
  listings: "Active listings",
  rentalYield: "Rental yield",
};

const DEFAULT_COLUMNS: AreaColumnKey[] = ["price", "psf", "volume", "yoy"];

function cellText(key: AreaColumnKey, value: number | null | undefined): string {
  switch (key) {
    case "price": return formatRM(value);
    case "psf": return formatPsfShort(value);
    case "yoy": return formatChangeVsYearAgo(value);
    case "rentalYield": return value == null ? "—" : `${value.toFixed(1)}%`;
    default: return value == null ? "—" : value.toLocaleString("en-MY");
  }
}

export type AreaTableProps = {
  rows: AreaRow[];
  /** value columns after the area name, in this order */
  columns?: AreaColumnKey[];
  labels?: Partial<Record<AreaColumnKey | "area", string>>;
  /** column sorted first (highest first); null keeps the rows' own order until a header is clicked */
  initialSort?: AreaColumnKey | null;
  /** aria-label of a header button ("Sort by Median price") */
  sortLabel?: (label: string) => string;
  /** link of an area's name (none on the page) */
  areaHref?: (row: AreaRow) => string;
  /** text under the table; null = none */
  note?: ReactNode;
  /** extra classes of the scroll box (e.g. no height cap in a dialog) */
  scrollClassName?: string;
};

/** Sortable area analytics table — latest reported period per area. */
export default function AreaTable({
  rows,
  columns = DEFAULT_COLUMNS,
  labels,
  initialSort = "psf",
  sortLabel = (label) => `Sort by ${label}`,
  areaHref,
  note,
  scrollClassName,
}: AreaTableProps) {
  const [sortKey, setSortKey] = useState<AreaColumnKey | null>(initialSort);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const label = (key: AreaColumnKey | "area") => labels?.[key] ?? AREA_TABLE_LABELS[key];

  const sorted = useMemo(() => {
    const copy = [...rows];
    if (!sortKey) return copy;
    copy.sort((a, b) => {
      const aValue = a[sortKey] ?? -Infinity;
      const bValue = b[sortKey] ?? -Infinity;
      return sortDirection === "asc" ? aValue - bValue : bValue - aValue;
    });
    return copy;
  }, [rows, sortKey, sortDirection]);

  function toggle(key: AreaColumnKey) {
    if (key === sortKey) {
      setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection("desc");
    }
  }

  return (
    <div>
      <div className={cn("max-h-96 overflow-auto rounded-lg border", scrollClassName)} data-testid="area-table-scroll">
        <Table wrapperClassName="overflow-visible">
          <TableHeader className="sticky top-0 z-10 bg-muted">
            <TableRow className="hover:bg-muted">
              <TableHead className="w-[30%]">{label("area")}</TableHead>
              {columns.map((key) => (
                <TableHead key={key} className="whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggle(key)}
                    className={cn(
                      "inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide transition-colors hover:text-foreground",
                      sortKey === key && "text-bronze-dark",
                    )}
                    aria-label={sortLabel(label(key))}
                  >
                    {label(key)}
                    {sortKey === key ? (
                      sortDirection === "desc" ? (
                        <ArrowDown className="h-3 w-3" />
                      ) : (
                        <ArrowUp className="h-3 w-3" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 opacity-40" />
                    )}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((r) => (
              <TableRow key={r.slug}>
                <TableCell>
                  {areaHref ? (
                    <Link href={areaHref(r)} className="font-medium text-foreground hover:text-bronze-dark hover:underline">
                      {r.name}
                    </Link>
                  ) : (
                    <div className="font-medium text-foreground">{r.name}</div>
                  )}
                  <div className="text-xs text-muted-foreground">{r.state}</div>
                </TableCell>
                {columns.map((key) =>
                  key === "yoy" ? (
                    <TableCell
                      key={key}
                      className={cn(
                        "tabular-nums",
                        r.yoy == null && "text-muted-foreground",
                        r.yoy != null && r.yoy >= 0 && "text-emerald-700",
                        r.yoy != null && r.yoy < 0 && "text-destructive",
                      )}
                    >
                      {cellText(key, r.yoy)}
                    </TableCell>
                  ) : (
                    <TableCell key={key} className="tabular-nums">{cellText(key, r[key])}</TableCell>
                  ),
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {note === undefined ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Click a column header to sort. Latest reported period per area. {CHANGE_VS_YEAR_AGO_NOTE}
        </p>
      ) : note === null ? null : (
        <p className="mt-3 text-xs text-muted-foreground">{note}</p>
      )}
    </div>
  );
}
