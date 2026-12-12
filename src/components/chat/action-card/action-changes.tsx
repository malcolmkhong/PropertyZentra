"use client";

/** The "what will change" table of a confirmation card: field · before → after (new values alone for new records). */
import { ArrowRight } from "lucide-react";
import type { ActionChangeView } from "@/lib/ai/assistants/types";
import { enumCodeLabel } from "@/lib/core/format";

/** A value as people read it: a whole enum code becomes its label ("SCHEDULED" → "Scheduled"); other text stays. */
const shown = (value: string) => (/^[A-Z][A-Z0-9_]*$/.test(value.trim()) ? enumCodeLabel(value.trim()) : value);

export function ActionChanges({ changes }: { changes: ActionChangeView[] }) {
  if (changes.length === 0) return null;
  return (
    <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
      {changes.map((change) => (
        <div key={change.field} className="contents">
          <dt className="truncate text-muted-foreground" title={change.label}>{change.label}</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-x-1.5 break-words">
            {change.before !== null && (
              <>
                <span className="text-muted-foreground line-through decoration-muted-foreground/50">{shown(change.before)}</span>
                <ArrowRight className="size-3 shrink-0 text-muted-foreground" aria-hidden />
              </>
            )}
            <span className="font-medium text-foreground">{change.after === null ? "—" : shown(change.after)}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
