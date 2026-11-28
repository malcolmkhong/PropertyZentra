"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPsfShort, formatRM } from "@/lib/format";
import { cn } from "@/lib/utils";

export type AreaRow = {
  slug: string;
  name: string;
  state: string;
  price: number;
  psf: number;
  volume: number;
  yoy: number | null;
};

type SortKey = "psf" | "price" | "volume" | "yoy";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "price", label: "Median price" },
  { key: "psf", label: "Median psf" },
  { key: "volume", label: "Volume (month)" },
  { key: "yoy", label: "YoY change" },
];

/** Sortable area analytics table — latest reported period per area. */
export default function AreaTable({ rows }: { rows: AreaRow[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("psf");
  const [dir, setDir] = useState<"asc" | "desc">("desc");

  const sorted = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const an = av == null ? -Infinity : av;
      const bn = bv == null ? -Infinity : bv;
      return dir === "asc" ? an - bn : bn - an;
    });
    return copy;
  }, [rows, sortKey, dir]);

  function toggle(key: SortKey) {
    if (key === sortKey) {
      setDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setDir("desc");
    }
  }

  return (
    <div>
      <div className="max-h-96 overflow-y-auto rounded-lg border" data-testid="area-table-scroll">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted">
            <TableRow className="hover:bg-muted">
              <TableHead className="w-[30%]">Area</TableHead>
              {COLUMNS.map((c) => (
                <TableHead key={c.key} className="whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggle(c.key)}
                    className={cn(
                      "inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide transition-colors hover:text-foreground",
                      sortKey === c.key && "text-bronze-dark",
                    )}
                    aria-label={`Sort by ${c.label}`}
                  >
                    {c.label}
                    {sortKey === c.key ? (
                      dir === "desc" ? (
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
                  <div className="font-medium text-foreground">{r.name}</div>
                  <div className="text-xs text-muted-foreground">{r.state}</div>
                </TableCell>
                <TableCell className="tabular-nums">{formatRM(r.price)}</TableCell>
                <TableCell className="tabular-nums">{formatPsfShort(r.psf)}</TableCell>
                <TableCell className="tabular-nums">{r.volume.toLocaleString("en-MY")}</TableCell>
                <TableCell
                  className={cn(
                    "tabular-nums",
                    r.yoy == null && "text-muted-foreground",
                    r.yoy != null && r.yoy >= 0 && "text-emerald-700",
                    r.yoy != null && r.yoy < 0 && "text-destructive",
                  )}
                >
                  {r.yoy == null ? "—" : `${r.yoy >= 0 ? "+" : ""}${r.yoy.toFixed(1)}%`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Click a column header to sort. Latest reported period per area, 12-month sample series.
      </p>
    </div>
  );
}
