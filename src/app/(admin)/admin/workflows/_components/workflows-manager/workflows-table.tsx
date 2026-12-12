"use client";

/** Workflows table: one row per workflow, each followed by its run-history row when expanded. */
import { Fragment } from "react";
import {
  CalendarClock, ChevronDown, ChevronRight, Hand, Pencil, PlayCircle, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, timeAgo, parseList, labelize } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import { WorkflowRunHistory } from "./workflow-run-history";
import { humanInterval, type WorkflowRow } from "./workflows-types";

export function WorkflowsTable({
  items,
  expandedId,
  setExpandedId,
  busyId,
  onPatch,
  onEdit,
  onRun,
  onDelete,
}: {
  items: WorkflowRow[];
  expandedId: string | null;
  setExpandedId: (updater: (currentId: string | null) => string | null) => void;
  busyId: string | null;
  onPatch: (row: WorkflowRow, body: Record<string, unknown>, successMessage: string) => void;
  onEdit: (row: WorkflowRow) => void;
  onRun: (row: WorkflowRow) => void;
  onDelete: (row: WorkflowRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
      <Table className="min-w-[960px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[26%]">Workflow</TableHead>
            <TableHead>Trigger</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Approval</TableHead>
            <TableHead>Last run</TableHead>
            <TableHead>Next run</TableHead>
            <TableHead className="w-[150px] text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((row) => {
            const steps = parseList<{ agentKey: string }>(row.steps);
            return (
              <Fragment key={row.id}>
                <TableRow>
                  <TableCell>
                    <div className="flex items-start gap-1">
                      <button
                        type="button"
                        onClick={() => setExpandedId((currentId) => (currentId === row.id ? null : row.id))}
                        className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={expandedId === row.id ? "Hide run history" : "Show run history"}
                        aria-expanded={expandedId === row.id}
                      >
                        {expandedId === row.id ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      </button>
                      <div className="min-w-0">
                        <p className="max-w-[260px] truncate text-sm font-medium" title={row.name}>{row.name}</p>
                        <p className="max-w-[260px] truncate text-xs text-muted-foreground" title={row.description ?? ""}>
                          {row.description ?? "No description"}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Steps: {steps.length > 0 ? steps.map((step) => step.agentKey).join(" -> ") : "none"}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <Badge variant="outline" className="w-fit gap-1">
                        {row.trigger === "SCHEDULE" ? <CalendarClock className="h-3 w-3" /> : <Hand className="h-3 w-3" />}
                        {labelize(row.trigger)}
                      </Badge>
                      {row.trigger === "SCHEDULE" && row.intervalMinutes && (
                        <span className="text-[11px] text-muted-foreground">{humanInterval(row.intervalMinutes)}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={row.status === "ACTIVE"}
                        disabled={busyId === row.id}
                        onCheckedChange={(active) => onPatch(row, { status: active ? "ACTIVE" : "PAUSED" }, active ? "Workflow activated" : "Workflow paused")}
                        aria-label={`Toggle ${row.name} active state`}
                      />
                      <span className={cn("text-xs font-medium", row.status === "ACTIVE" ? "text-emerald-700" : "text-muted-foreground")}>
                        {labelize(row.status)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {row.requireApproval ? (
                      <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">Required</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">Direct</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.lastRunAt ? timeAgo(row.lastRunAt) : "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.nextRunAt ? formatDateTime(row.nextRunAt) : "—"}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="outline" size="sm" className="h-8" onClick={() => onEdit(row)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button variant="outline" size="sm" className="h-8 text-bronze-dark hover:bg-bronze-50" disabled={busyId === row.id} onClick={() => onRun(row)}>
                        <PlayCircle className="h-3.5 w-3.5" /> Run
                      </Button>
                      <Button variant="outline" size="icon" className="h-8 w-8 text-destructive" aria-label={`Delete ${row.name}`} onClick={() => onDelete(row)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                {expandedId === row.id && <WorkflowRunHistory row={row} />}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
