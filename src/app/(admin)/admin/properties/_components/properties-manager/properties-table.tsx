"use client";

/** Admin properties table with loading overlay and row actions (feature, edit, verify, reject, delete). */
import {
  BadgeCheck,
  Ban,
  Building2,
  Pencil,
  ShieldCheck,
  Star,
  Trash2,
} from "lucide-react";
import { TableLoadingOverlay } from "@/components/admin/table-loading-overlay";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRM, formatDate, labelize, parseList, PROPERTY_TYPE_LABELS, STATUS_LABELS } from "@/lib/core/format";
import { PROPERTY_STATUS_BADGE } from "@/lib/core/status-badges";
import { canApprove, type PropertyListItem } from "./properties-types";

export function PropertiesTable({
  items,
  loading,
  onToggleFeatured,
  onEdit,
  onApprove,
  onReject,
  onDelete,
}: {
  items: PropertyListItem[];
  loading: boolean;
  onToggleFeatured: (row: PropertyListItem) => void;
  onEdit: (row: PropertyListItem) => void;
  onApprove: (row: PropertyListItem) => void;
  onReject: (row: PropertyListItem) => void;
  onDelete: (row: PropertyListItem) => void;
}) {
  return (
    <div className="relative">
      <TableLoadingOverlay loading={loading} />
      <Table className="min-w-[980px]">
        <TableHeader>
          <TableRow>
            <TableHead>Listing</TableHead>
            <TableHead className="text-right">Price</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Beds / Baths</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Verification</TableHead>
            <TableHead>Featured</TableHead>
            <TableHead>Posted / views</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 && !loading && (
            <TableRow>
              <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                No properties match the current filters
              </TableCell>
            </TableRow>
          )}
          {items.map((row) => {
            const thumbnailUrl = parseList<string>(row.images)[0];
            return (
              <TableRow key={row.id}>
                <TableCell className="max-w-[280px] py-2">
                  <div className="flex items-center gap-2.5">
                    <div className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                      {thumbnailUrl ? (
                        <img src={thumbnailUrl} alt={row.title} className="h-full w-full object-cover" />
                      ) : (
                        <Building2 className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium" title={row.title}>
                        {row.title.length > 40 ? `${row.title.slice(0, 40)}...` : row.title}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {row.areaName ?? row.address}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-right">{formatRM(row.price)}</TableCell>
                <TableCell className="text-muted-foreground">
                  {PROPERTY_TYPE_LABELS[row.propertyType] ?? labelize(row.propertyType)}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {row.bedrooms} bd / {row.bathrooms} ba
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={PROPERTY_STATUS_BADGE[row.status] ?? ""}>
                    {STATUS_LABELS[row.status] ?? labelize(row.status)}
                  </Badge>
                </TableCell>
                <TableCell>
                  {row.verification === "VERIFIED" ? (
                    <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                      <BadgeCheck className="h-3 w-3" /> Verified
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">
                      {labelize(row.verification)}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onToggleFeatured(row)}
                    className="h-11 w-11 sm:h-8 sm:w-8"
                    aria-label={row.featured ? "Remove from featured" : "Mark as featured"}
                    title={row.featured ? "Remove from featured" : "Mark as featured"}
                  >
                    <Star className={row.featured ? "h-4 w-4 fill-bronze text-bronze" : "h-4 w-4 text-muted-foreground"} />
                  </Button>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {formatDate(row.postedAt)}
                  {/* page views — admin only, never shown on the public site */}
                  <span className="block text-xs tabular-nums">{row.viewCount.toLocaleString("en-MY")} views</span>
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onEdit(row)}
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label="Edit property"
                      title="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onApprove(row)}
                      disabled={!canApprove(row)}
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label="Approve property"
                      title="Approve (sets VERIFIED, activates pending)"
                    >
                      <ShieldCheck className="h-4 w-4 text-bronze-dark" />
                    </Button>
                    {row.status !== "REJECTED" && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => onReject(row)}
                        className="h-11 w-11 sm:h-8 sm:w-8"
                        aria-label="Reject property"
                        title="Reject with a reason (agent is notified)"
                      >
                        <Ban className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onDelete(row)}
                      className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                      aria-label="Delete property"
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
