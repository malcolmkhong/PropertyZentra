"use client";

/** Admin transactions table with loading overlay and per-row delete action. */
import { Trash2 } from "lucide-react";
import { TableLoadingOverlay } from "@/components/admin/table-loading-overlay";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPsf, formatRM, formatSqft, formatDate, labelize, PROPERTY_TYPE_LABELS } from "@/lib/core/format";
import type { TransactionListItem } from "./transactions-types";

export function TransactionsTable({
  items,
  loading,
  onDelete,
}: {
  items: TransactionListItem[];
  loading: boolean;
  onDelete: (row: TransactionListItem) => void;
}) {
  return (
    <div className="relative">
      <TableLoadingOverlay loading={loading} />
      <Table className="min-w-[860px]">
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Area</TableHead>
            <TableHead>Type</TableHead>
            <TableHead className="text-right">Size</TableHead>
            <TableHead className="text-right">Psf</TableHead>
            <TableHead className="text-right">Price</TableHead>
            <TableHead>Source</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 && !loading && (
            <TableRow>
              <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                No transactions match the current filters
              </TableCell>
            </TableRow>
          )}
          {items.map((row) => (
            <TableRow key={row.id}>
              <TableCell>{formatDate(row.date)}</TableCell>
              <TableCell className="text-muted-foreground">{row.areaName ?? "—"}</TableCell>
              <TableCell className="text-muted-foreground">
                {PROPERTY_TYPE_LABELS[row.propertyType] ?? labelize(row.propertyType)}
              </TableCell>
              <TableCell className="text-right">{formatSqft(row.size)}</TableCell>
              <TableCell className="text-right">{formatPsf(row.psf)}</TableCell>
              <TableCell className="text-right font-medium">{formatRM(row.price)}</TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{row.source}</span>
                  {row.isSample && (
                    <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                      Sample
                    </Badge>
                  )}
                </div>
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onDelete(row)}
                    className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                    aria-label="Delete transaction"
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
