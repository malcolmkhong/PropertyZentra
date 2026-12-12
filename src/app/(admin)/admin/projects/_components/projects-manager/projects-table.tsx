"use client";

/** Admin projects manager: results table with loading overlay and per-row edit / verify / delete actions. */
import { BadgeCheck, Building2, Pencil, Trash2 } from "lucide-react";
import { TableLoadingOverlay } from "@/components/admin/table-loading-overlay";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPsfShort, labelize, parseList, TENURE_LABELS } from "@/lib/core/format";
import { PROPERTY_STATUS_BADGE } from "@/lib/core/status-badges";
import { PROJECT_TYPE_LABELS, type ProjectListItem } from "./projects-types";

export function ProjectsTable({
  items,
  loading,
  onEdit,
  onToggleVerified,
  onDelete,
}: {
  items: ProjectListItem[];
  loading: boolean;
  onEdit: (row: ProjectListItem) => void;
  onToggleVerified: (row: ProjectListItem) => void;
  onDelete: (row: ProjectListItem) => void;
}) {
  return (
    <div className="relative">
      <TableLoadingOverlay loading={loading} />
      <Table className="min-w-[980px]">
        <TableHeader>
          <TableRow>
            <TableHead>Project</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Area</TableHead>
            <TableHead>Tenure</TableHead>
            <TableHead className="text-right">Units</TableHead>
            <TableHead className="text-right">Floors</TableHead>
            <TableHead className="text-right">Median psf</TableHead>
            <TableHead>Verified</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 && !loading && (
            <TableRow>
              <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                No projects match the current filters
              </TableCell>
            </TableRow>
          )}
          {items.map((row) => {
            const thumbnailUrl = row.image ?? parseList<string>(row.images)[0];
            return (
              <TableRow key={row.id}>
                <TableCell className="max-w-[240px] py-2">
                  <div className="flex items-center gap-2.5">
                    <div className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                      {thumbnailUrl ? (
                        <img src={thumbnailUrl} alt={row.name} className="h-full w-full object-cover" />
                      ) : (
                        <Building2 className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium" title={row.name}>{row.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{row.developer}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{PROJECT_TYPE_LABELS[row.type] ?? labelize(row.type)}</TableCell>
                <TableCell className="text-muted-foreground">{row.areaName ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{TENURE_LABELS[row.tenure] ?? labelize(row.tenure)}</TableCell>
                <TableCell className="text-right">{row.totalUnits ?? "—"}</TableCell>
                <TableCell className="text-right">{row.floors ?? "—"}</TableCell>
                <TableCell className="text-right">{row.medianPsf != null ? formatPsfShort(row.medianPsf) : "—"}</TableCell>
                <TableCell>
                  {row.verified ? (
                    <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                      <BadgeCheck className="h-3 w-3" /> Verified
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">
                      Unverified
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={PROPERTY_STATUS_BADGE[row.status] ?? ""}>
                    {labelize(row.status)}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onEdit(row)}
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label="Edit project"
                      title="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onToggleVerified(row)}
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label={row.verified ? "Remove verification" : "Verify project"}
                      title={row.verified ? "Remove verification" : "Verify"}
                    >
                      <BadgeCheck className={row.verified ? "h-4 w-4 text-bronze-dark" : "h-4 w-4 text-muted-foreground"} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onDelete(row)}
                      className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                      aria-label="Delete project"
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
