"use client";

/** Admin blog manager: posts table (or empty state) with status actions menu and expandable version history. */
import {
  CalendarClock, ChevronDown, ChevronRight, FileText, History, MoreHorizontal,
  Pencil, Plus, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, timeAgo, labelize } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import { STATUS_BADGE, type BlogPostRow } from "./blog-types";

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={cn(STATUS_BADGE[status])}>
      {labelize(status)}
    </Badge>
  );
}

export function BlogTable({
  items,
  expanded,
  onToggleExpanded,
  onNew,
  onEdit,
  onTransition,
  onSchedule,
  onDelete,
}: {
  items: BlogPostRow[];
  expanded: string | null;
  onToggleExpanded: (id: string) => void;
  onNew: () => void;
  onEdit: (row: BlogPostRow) => void;
  onTransition: (row: BlogPostRow, next: string) => void;
  onSchedule: (row: BlogPostRow) => void;
  onDelete: (row: BlogPostRow) => void;
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title="No posts found"
        description="Adjust the filters or create a new blog post to get started."
        action={<Button onClick={onNew}><Plus className="h-4 w-4" /> New post</Button>}
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
      <Table className="min-w-[920px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[28%]">Title</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Author</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Ver.</TableHead>
            <TableHead className="text-right">Views</TableHead>
            <TableHead>Published</TableHead>
            <TableHead>Updated</TableHead>
            <TableHead className="w-[110px] text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <div className="flex items-start gap-1">
                  <button
                    type="button"
                    onClick={() => onToggleExpanded(row.id)}
                    className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={expanded === row.id ? "Hide version history" : "Show version history"}
                    aria-expanded={expanded === row.id}
                  >
                    {expanded === row.id ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                  <div className="min-w-0">
                    <p className="max-w-[280px] truncate text-sm font-medium" title={row.title}>{row.title}</p>
                    <p className="max-w-[280px] truncate text-xs text-muted-foreground">/{row.slug}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">{row.category}</TableCell>
              <TableCell className="text-sm text-muted-foreground">{row.author}</TableCell>
              <TableCell><StatusBadge status={row.status} /></TableCell>
              <TableCell>
                <Badge variant="outline" className="font-mono text-xs">v{row.version}</Badge>
              </TableCell>
              <TableCell className="text-right font-mono text-xs">{row.views.toLocaleString("en-MY")}</TableCell>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.publishedAt ? formatDateTime(row.publishedAt) : "—"}</TableCell>
              <TableCell className="whitespace-nowrap text-xs text-muted-foreground" title={formatDateTime(row.updatedAt)}>{timeAgo(row.updatedAt)}</TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-1">
                  <Button variant="outline" size="sm" className="h-8" onClick={() => onEdit(row)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="icon" className="h-8 w-8" aria-label={`Actions for ${row.title}`}>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuLabel>Status transitions</DropdownMenuLabel>
                      {row.status !== "IN_REVIEW" && (
                        <DropdownMenuItem onClick={() => onTransition(row, "IN_REVIEW")}>Send to review</DropdownMenuItem>
                      )}
                      {row.status === "IN_REVIEW" && (
                        <DropdownMenuItem onClick={() => onTransition(row, "APPROVED")}>Approve</DropdownMenuItem>
                      )}
                      {row.status !== "PUBLISHED" && (
                        <DropdownMenuItem onClick={() => onTransition(row, "PUBLISHED")}>Publish now</DropdownMenuItem>
                      )}
                      {row.status !== "SCHEDULED" && row.status !== "PUBLISHED" && (
                        <DropdownMenuItem onClick={() => onSchedule(row)}>
                          <CalendarClock className="h-3.5 w-3.5" /> Schedule...
                        </DropdownMenuItem>
                      )}
                      {row.status !== "ARCHIVED" && (
                        <DropdownMenuItem onClick={() => onTransition(row, "ARCHIVED")}>Archive</DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive" onClick={() => onDelete(row)}>
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </TableCell>
            </TableRow>
          ))}

          {/* Version history expandable rows */}
          {items.filter((item) => item.id === expanded).map((row) => (
            <TableRow key={`${row.id}-versions`} className="hover:bg-transparent">
              <TableCell colSpan={9} className="bg-muted/40">
                <div className="flex items-center gap-2 pb-2">
                  <History className="h-3.5 w-3.5 text-bronze" />
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Version history</p>
                  <Badge variant="outline" className="font-mono text-[10px]">current v{row.version}</Badge>
                </div>
                {row.versions.length === 0 ? (
                  <p className="pb-1 text-sm text-muted-foreground">
                    No archived versions yet. A version snapshot is captured automatically whenever the title or content changes.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-1.5 pb-1">
                    {row.versions.map((version) => (
                      <li key={version.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-md border bg-card px-3 py-2">
                        <Badge variant="outline" className="font-mono text-[10px]">version{version.version}</Badge>
                        <span className="text-xs text-muted-foreground">{formatDateTime(version.createdAt)}</span>
                        <span className="text-xs text-muted-foreground">by {version.editedBy ?? "unknown"}</span>
                        <span className="min-w-0 flex-1 truncate text-xs text-foreground/80" title={version.content}>
                          {version.content.slice(0, 80)}{version.content.length > 80 ? "..." : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
