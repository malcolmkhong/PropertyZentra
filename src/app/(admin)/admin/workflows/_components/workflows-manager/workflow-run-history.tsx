"use client";

/** Expandable table row listing a workflow's most recent runs. */
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatDateTime, labelize } from "@/lib/core/format";
import { RUN_STATUS_BADGE, humanDuration, type WorkflowRow } from "./workflows-types";

export function WorkflowRunHistory({ row }: { row: WorkflowRow }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={7} className="bg-muted/40">
        <div className="flex items-center gap-2 pb-2">
          <History className="h-3.5 w-3.5 text-bronze" />
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recent runs (latest 5)</p>
        </div>
        {row.runs.length === 0 ? (
          <p className="pb-1 text-sm text-muted-foreground">
            No runs recorded yet. Scheduled executions appear here once the scheduler engine runs this workflow.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5 pb-1">
            {row.runs.map((run) => (
              <li key={run.id} className="rounded-md border bg-card px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Badge variant="outline" className={RUN_STATUS_BADGE[run.status]}>{labelize(run.status)}</Badge>
                  <span className="text-xs text-muted-foreground">{formatDateTime(run.startedAt)}</span>
                  <span className="text-xs text-muted-foreground">duration {humanDuration(run.durationMs)}</span>
                  <span className="text-xs text-muted-foreground">{run.itemsCreated} item{run.itemsCreated === 1 ? "" : "s"} created</span>
                  <Badge variant="outline" className="font-mono text-[10px]">{run.trigger}</Badge>
                </div>
                {run.summary && <p className="mt-1 max-w-[640px] truncate text-xs text-foreground/80" title={run.summary}>{run.summary}</p>}
                {run.error && <p className="mt-1 text-xs text-destructive" title={run.error}>Error: {run.error}</p>}
              </li>
            ))}
          </ul>
        )}
      </TableCell>
    </TableRow>
  );
}
