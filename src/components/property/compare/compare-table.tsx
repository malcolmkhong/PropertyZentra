"use client";

/**
 * Listing comparison: side-by-side feature table with "Best" highlighting, shared-facilities toggle
 * and verification row — the /compare page and the chat's listing-compare block. `compact` (the
 * chat) uses narrower columns so two listings fit a 400 px dock before the table scrolls sideways.
 */
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/core/utils";
import { bestIndexes, type CompareItem, type RowDef } from "./compare-types";

export function CompareTable({
  items,
  rows,
  allSale,
  sharedFacilities,
  facilitiesOpen,
  onToggleFacilities,
  compact = false,
}: {
  items: CompareItem[];
  rows: RowDef[];
  allSale: boolean;
  sharedFacilities: string[];
  facilitiesOpen: boolean;
  onToggleFacilities: () => void;
  compact?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
      <Table className={compact ? "min-w-0" : "min-w-[720px]"}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={compact ? "w-28 min-w-28" : "w-44 min-w-44"}>Feature</TableHead>
            {items.map((p) => (
              <TableHead key={p.id} className={compact ? "min-w-[140px]" : "min-w-[190px]"}>
                <Link href={`/property/${p.slug}`} className="line-clamp-2 text-sm font-medium text-foreground hover:text-bronze-dark">
                  {p.title}
                </Link>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const bestColumns = row.best && !(row.bestOnlyIfAllSale && !allSale)
              ? bestIndexes(items.map(row.value), row.best)
              : new Set<number>();
            return (
              <TableRow key={row.label} className="hover:bg-transparent">
                <TableCell className="align-top text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {row.label}
                </TableCell>
                {items.map((item, column) => (
                  <TableCell
                    key={item.id}
                    className={cn("align-top text-sm text-foreground", bestColumns.has(column) && "bg-bronze-50")}
                  >
                    {row.render(item)}
                    {bestColumns.has(column) && (
                      <span className="ml-2 inline-block rounded-full bg-bronze-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-bronze-dark">
                        Best
                      </span>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            );
          })}

          {/* Facilities row */}
          <TableRow className="hover:bg-transparent">
            <TableCell className="align-top text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Facilities
            </TableCell>
            <TableCell
              colSpan={items.length}
              className="align-top text-sm text-foreground"
            >
              <button
                type="button"
                onClick={onToggleFacilities}
                aria-expanded={facilitiesOpen}
                className="inline-flex items-center gap-1.5 font-medium text-bronze-dark hover:underline"
              >
                {sharedFacilities.length > 0
                  ? `${sharedFacilities.length} shared ${sharedFacilities.length === 1 ? "facility" : "facilities"}`
                  : "No shared facilities"}
                <span className="text-xs text-muted-foreground">{facilitiesOpen ? "hide" : "show list"}</span>
              </button>
              {facilitiesOpen && (
                <ul className="mt-2.5 flex flex-wrap gap-1.5">
                  {sharedFacilities.map((facility) => (
                    <li key={facility} className="rounded-full border bg-background px-2.5 py-1 text-xs text-foreground/90">
                      {facility}
                    </li>
                  ))}
                  {sharedFacilities.length === 0 && (
                    <li className="text-xs text-muted-foreground">
                      None of the selected properties share identical facility names.
                    </li>
                  )}
                </ul>
              )}
            </TableCell>
          </TableRow>

          {/* Verification row */}
          <TableRow className="hover:bg-transparent">
            <TableCell className="align-top text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Verification
            </TableCell>
            {items.map((p) => (
              <TableCell key={p.id} className={cn("align-top text-sm", p.verification === "VERIFIED" && "bg-bronze-50")}>
                {p.verification === "VERIFIED" ? (
                  <Badge className="bg-bronze text-white hover:bg-bronze">Verified</Badge>
                ) : p.verification === "AGENT_SUBMITTED" ? (
                  <Badge variant="outline" className="text-muted-foreground">Agent-submitted</Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground">Unverified</Badge>
                )}
              </TableCell>
            ))}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
