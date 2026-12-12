"use client";

/** Admin areas manager: results table with loading overlay and per-row edit / delete actions. */
import { MapPin, Pencil, Trash2 } from "lucide-react";
import { TableLoadingOverlay } from "@/components/admin/table-loading-overlay";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPsfShort } from "@/lib/core/format";
import type { AreaListItem } from "./areas-types";

export function AreasTable({
  items,
  loading,
  onEdit,
  onDelete,
}: {
  items: AreaListItem[];
  loading: boolean;
  onEdit: (row: AreaListItem) => void;
  onDelete: (row: AreaListItem) => void;
}) {
  return (
    <div className="relative">
      <TableLoadingOverlay loading={loading} />
      <Table className="min-w-[860px]">
        <TableHeader>
          <TableRow>
            <TableHead>Area</TableHead>
            <TableHead>State / City</TableHead>
            <TableHead className="text-right">Median psf</TableHead>
            <TableHead className="text-right">Listings</TableHead>
            <TableHead className="text-right">Volume 12m</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 && !loading && (
            <TableRow>
              <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                No areas match the current filters
              </TableCell>
            </TableRow>
          )}
          {items.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="max-w-[240px] py-2">
                <div className="flex items-center gap-2.5">
                  <div className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                    {row.image ? (
                      <img src={row.image} alt={row.name} className="h-full w-full object-cover" />
                    ) : (
                      <MapPin className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{row.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{row.slug}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {row.state} / {row.city}
              </TableCell>
              <TableCell className="text-right">{row.medianPsf != null ? formatPsfShort(row.medianPsf) : "—"}</TableCell>
              <TableCell className="text-right">{row.listingsCount}</TableCell>
              <TableCell className="text-right">
                {row.volume12m != null ? row.volume12m.toLocaleString("en-MY") : "—"}
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onEdit(row)}
                    className="h-11 w-11 sm:h-8 sm:w-8"
                    aria-label="Edit area"
                    title="Edit"
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onDelete(row)}
                    className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                    aria-label="Delete area"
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
