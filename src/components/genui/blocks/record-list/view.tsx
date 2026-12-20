"use client";

/**
 * record-list view: viewing requests, enquiries, leads or approval requests as a list with the
 * screens' status badges (src/lib/core/status-badges.ts). Each record: its title (the listing links to
 * its page) and badge, then the time (Malaysia time, as the tool wrote it) and a few facts that
 * wrap. Narrow container: first 5 records; regular: first 8; "Show all n";
 * Expand shows every record. Enquiries offer "Conversation" (a chat message to the assistant); row
 * actions (row-actions.tsx) prepare a change through the usual confirmation card.
 */
import { useState } from "react";
import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { fillText } from "@/lib/chat/chat-i18n";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { AI_ACTION_STATUS_BADGE, ENQUIRY_STATUS_BADGE, LEAD_STATUS_BADGE, VIEWING_STATUS_BADGE } from "@/lib/core/status-badges";
import { cn } from "@/lib/core/utils";
import { RowActions } from "./row-actions";
import { RECORD_LIST_TEXT, recordCountText, recordStatusLabel, rowFacts, rowTitle, type RecordListProps, type RecordListState, type RecordRow, type RecordType } from "./spec";

const STATUS_BADGE: Record<RecordType, Record<string, string>> = {
  viewing: VIEWING_STATUS_BADGE,
  enquiry: ENQUIRY_STATUS_BADGE,
  lead: LEAD_STATUS_BADGE,
  approval: AI_ACTION_STATUS_BADGE,
};

/** Records before "Show all" (narrow / regular container). */
const FIRST = { narrow: 5, regular: 8 } as const;

function collapsedClass(index: number): string {
  if (index >= FIRST.regular) return "hidden";
  if (index >= FIRST.narrow) return "hidden @[420px]:flex";
  return "";
}

function RecordItem({ row, recordType, lang, onConversation, children }: { row: RecordRow; recordType: RecordType; lang: BlockViewProps["lang"]; onConversation?: () => void; children?: React.ReactNode }) {
  const text = RECORD_LIST_TEXT[lang];
  const title = rowTitle(row, lang);
  const facts = rowFacts(recordType, row, lang);
  return (
    <>
      <div className="flex min-w-0 items-start justify-between gap-2">
        {row.slug ? (
          <Link href={`/property/${row.slug}`} className="line-clamp-2 min-w-0 text-xs font-medium text-foreground hover:text-bronze-dark hover:underline">
            {title}
          </Link>
        ) : (
          <span className={cn("line-clamp-2 min-w-0 text-xs font-medium", !row.title && "text-muted-foreground")}>{title}</span>
        )}
        <Badge variant="outline" className={cn("shrink-0 text-[10px]", STATUS_BADGE[recordType][row.status])}>{recordStatusLabel(recordType, row.status)}</Badge>
      </div>
      <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
        <time dateTime={row.at}>{row.when}</time>
        {facts.map((fact, index) => (
          <span key={index} className="min-w-0 break-words before:mr-2 before:content-['·']">{fact}</span>
        ))}
      </div>
      {row.message && <p className="line-clamp-2 text-[11px] italic text-muted-foreground">“{row.message}”</p>}
      {onConversation && (
        <button type="button" onClick={onConversation} className="inline-flex h-7 w-fit items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-bronze-dark hover:bg-muted max-sm:h-11">
          <MessagesSquare className="size-3.5" aria-hidden />
          {text.openConversation}
        </button>
      )}
      {children}
    </>
  );
}

export function View({ props, state, lang, role, expanded, readOnly, onAction }: BlockViewProps<RecordListProps, RecordListState>) {
  const [showAll, setShowAll] = useState(false);
  const text = RECORD_LIST_TEXT[lang];
  if (props.rows.length === 0) return <p className="text-xs text-muted-foreground">{fillText(text.none, { noun: text[props.recordType] })}</p>;

  const collapsed = !expanded && !showAll;
  const conversation = (row: RecordRow) =>
    props.recordType === "enquiry" && !readOnly ? () => void onAction("openConversation", { id: row.id, title: rowTitle(row, lang) }) : undefined;

  return (
    <section aria-label={props.title ?? recordCountText(props, lang)} className="@container flex w-full min-w-0 flex-col gap-2">
      <p className="pr-9 text-xs text-muted-foreground max-sm:pr-12">
        {props.title ? `${props.title} · ` : ""}{recordCountText(props, lang)}
      </p>
      <ul className="flex flex-col divide-y rounded-lg border">
        {props.rows.map((row, index) => (
          <li key={row.id} className={cn("flex flex-col gap-1 px-3 py-2", collapsed && collapsedClass(index))}>
            <RecordItem row={row} recordType={props.recordType} lang={lang} onConversation={conversation(row)}>
              {!readOnly && <RowActions recordType={props.recordType} row={row} lang={lang} role={role} state={state} onAction={onAction} />}
            </RecordItem>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {!expanded && props.rows.length > FIRST.narrow && (
          <button
            type="button"
            onClick={() => setShowAll((current) => !current)}
            className={cn("h-7 rounded-md px-1.5 font-medium text-bronze-dark hover:bg-muted max-sm:h-11", props.rows.length <= FIRST.regular && !showAll && "@[420px]:hidden")}
          >
            {showAll ? text.showFewer : fillText(text.showAll, { n: props.rows.length })}
          </button>
        )}
        {props.link && (
          <Link href={props.link} className="inline-flex h-7 items-center rounded-md px-1.5 font-medium text-bronze-dark hover:bg-muted max-sm:h-11">
            {text.openAll}
          </Link>
        )}
      </div>
    </section>
  );
}

export function Skeleton({ props }: BlockSkeletonProps<RecordListProps>) {
  const rows = Math.min(props.expected ?? 4, FIRST.narrow);
  return (
    <div aria-busy className="flex w-full flex-col divide-y rounded-lg border">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex flex-col gap-1.5 px-3 py-2.5">
          <div className="flex justify-between gap-3">
            <div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
            <div className="h-3 w-14 animate-pulse rounded bg-muted" />
          </div>
          <div className="h-2.5 w-2/5 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
