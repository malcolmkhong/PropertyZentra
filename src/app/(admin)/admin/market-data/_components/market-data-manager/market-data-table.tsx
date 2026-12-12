"use client";

/** Admin market-data table with loading overlay and per-row edit / delete actions. */
import { Pencil, Trash2 } from "lucide-react";
import { TableLoadingOverlay } from "@/components/admin/table-loading-overlay";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatPsfShort, formatRM, labelize } from "@/lib/core/format";
import { SCOPE_BADGE, type MarketDataListItem } from "./market-data-types";

export function MarketDataTable({
  items,
  loading,
  onEdit,
  onDelete,
}: {
  items: MarketDataListItem[];
  loading: boolean;
  onEdit: (row: MarketDataListItem) => void;
  onDelete: (row: MarketDataListItem) => void;
}) {
  return (
    <div className="relative">
      <TableLoadingOverlay loading={loading} />
      <Table className="min-w-[900px]">
        <TableHeader>
          <TableRow>
            <TableHead>Period</TableHead>
            <TableHead>Scope</TableHead>
            <TableHead>Scope value</TableHead>
            <TableHead className="text-right">Median price</TableHead>
            <TableHead className="text-right">Median psf</TableHead>
            <TableHead className="text-right">Volume</TableHead>
            <TableHead className="text-right">YoY</TableHead>
            <TableHead>Source</TableHead>
            <TableHead>Updated</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 && !loading && (
            <TableRow>
              <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                No market data matches the current filters
              </TableCell>
            </TableRow>
          )}
          {items.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="font-medium">{row.period}</TableCell>
              <TableCell>
                <Badge variant="outline" className={SCOPE_BADGE[row.scope] ?? ""}>
                  {labelize(row.scope)}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">{row.scopeValue}</TableCell>
              <TableCell className="text-right">{formatRM(row.medianPrice)}</TableCell>
              <TableCell className="text-right">{formatPsfShort(row.medianPsf)}</TableCell>
              <TableCell className="text-right">{row.volume.toLocaleString("en-MY")}</TableCell>
              <TableCell className="text-right">
                {row.yoyChange != null ? `${row.yoyChange > 0 ? "+" : ""}${row.yoyChange.toFixed(1)}%` : "—"}
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{row.source}</span>
                  {row.verified && (
                    <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                      Verified
                    </Badge>
                  )}
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">{formatDateTime(row.updatedAt)}</TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onEdit(row)}
                    className="h-11 w-11 sm:h-8 sm:w-8"
                    aria-label="Edit market data"
                    title="Edit"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onDelete(row)}
                    className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                    aria-label="Delete market data"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
