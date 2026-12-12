"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Bot, Check, Loader2, MessageSquare, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { timeAgo, labelize, readableResultText } from "@/lib/core/format";
import { AI_ACTION_STATUS_BADGE } from "@/lib/core/status-badges";
import { cn } from "@/lib/core/utils";
import { LINKED_CHAT_PARAM, useDockStore } from "@/components/chat/dock-store";

export type ApprovalRow = {
  id: string;
  type: string;
  refId: string;
  title: string;
  summary: string | null;
  payload: string | null;
  submittedBy: string;
  /** person / copilot name for submittedBy (server-resolved) */
  requester?: string;
  /** AI actions: the chat assistant the request came from ("Console Assistant") */
  assistant?: string | null;
  chatSessionId?: string | null;
  source: string;
  status: string;
  notes: string | null;
  /** result line or failure reason (AI actions), skipped side effect (other types) */
  outcome?: string | null;
  requestedAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
};

export type Decision = "APPROVE" | "REJECT";

/** What approving / rejecting does for each approval type (shown on pending cards). */
const DECISION_HINTS: Record<string, { approve: string; reject: string }> = {
  PROPERTY: {
    approve: "Approving will activate this listing and mark it verified.",
    reject: "Rejecting will set the listing to inactive.",
  },
  PROJECT: {
    approve: "Approving will activate this project and mark it verified.",
    reject: "Rejecting records the decision; the project record is unchanged.",
  },
  BLOG: {
    approve: "Approving will publish this article immediately.",
    reject: "Rejecting will archive this article.",
  },
  NEWS: {
    approve: "Approving will publish this news entry and mark it verified.",
    reject: "Rejecting will archive this news entry.",
  },
  TRANSACTION: {
    approve: "Approving records this transaction batch as verified data.",
    reject: "Rejecting records the decision; no data change.",
  },
  MARKET_DATA: {
    approve: "Approving records this statistics batch as verified.",
    reject: "Rejecting records the decision; no data change.",
  },
  AI_ACTION: {
    approve: "Approving runs the requested action immediately and reports the result on the requester's chat card; if it fails, the request is marked Failed.",
    reject: "Rejecting denies the request (your note is shown to the requester) — nothing is executed.",
  },
};

/** Badge text per status (PROPOSED is a chat card nobody submitted yet). */
export const STATUS_LABEL: Record<string, string> = {
  PROPOSED: "Draft in chat",
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
};

/** Closed without anyone deciding: no reviewer, no notes. */
const CLOSED_BY_REQUESTER = new Set(["PROPOSED", "CANCELLED", "EXPIRED"]);

type ActionChange = { label: string; before: string | null; after: string | null };

/** The requested change of an AI action, readable without opening the technical details. */
function RequestedChanges({ payload, type }: { payload: string | null; type: string }) {
  if (type !== "AI_ACTION" || !payload) return null;
  let changes: ActionChange[] = [];
  let target: { label: string; href?: string } | undefined;
  try {
    const parsed = JSON.parse(payload) as { args?: Record<string, unknown>; preview?: { changes?: ActionChange[]; target?: { label: string; href?: string } } };
    target = parsed.preview?.target;
    changes = parsed.preview?.changes
      ?? Object.entries(parsed.args ?? {}).map(([label, after]) => ({ label, before: null, after: typeof after === "string" ? after : JSON.stringify(after) }));
  } catch { /* unreadable payload: technical details still show it raw */ }
  if (changes.length === 0 && !target) return null;
  return (
    <div className="grid gap-1 rounded-md border px-2.5 py-1.5 text-xs">
      {target && (
        <p className="text-muted-foreground">
          Target:{" "}
          {target.href ? (
            <Link href={target.href} className="inline-flex items-center gap-0.5 font-medium text-foreground underline-offset-2 hover:underline">
              {target.label} <ArrowUpRight className="h-3 w-3" aria-hidden />
            </Link>
          ) : <span className="font-medium text-foreground">{target.label}</span>}
        </p>
      )}
      <ul className="grid gap-0.5">
        {changes.slice(0, 10).map((change) => (
          <li key={change.label} className="flex flex-wrap gap-1">
            <span className="font-medium">{change.label}:</span>
            {change.before !== null && <span className="text-muted-foreground line-through">{change.before}</span>}
            <span>{change.before !== null ? "→ " : ""}{change.after ?? "(cleared)"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TYPE_BADGE: Record<string, string> = {
  AI_ACTION: "border-transparent bg-bronze text-charcoal",
};

function PayloadViewer({ payload, type }: { payload: string | null; type: string }) {
  const [open, setOpen] = useState(false);
  if (type !== "AI_ACTION" || !payload) return null;
  let prettyPayload = payload;
  try { prettyPayload = JSON.stringify(JSON.parse(payload), null, 2); } catch { /* keep raw */ }
  return (
    <div className="rounded-md border bg-muted/40">
      <button
        type="button"
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        className="flex w-full items-center justify-between px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        aria-expanded={open}
      >
        Technical details — exact tool request (raw, unmodified)
        <span>{open ? "−" : "+"}</span>
      </button>
      {open && (
        <pre className="max-h-56 overflow-auto scrollbar-thin border-t px-3 py-2 font-mono text-[11px] leading-relaxed">{prettyPayload}</pre>
      )}
    </div>
  );
}

/**
 * Where an AI action came from: the assistant, and a link to the chat when it is the viewer's own.
 * A plain click opens the dock on that chat right here (Q6); the link itself works in a new tab.
 */
function ChatOrigin({ item, currentUserId }: { item: ApprovalRow; currentUserId: string }) {
  const openChat = useDockStore((state) => state.openChat);
  if (item.type !== "AI_ACTION" || !item.assistant) return null;
  const own = item.chatSessionId && item.submittedBy === currentUserId;
  const openInDock = (event: React.MouseEvent) => {
    if (!item.chatSessionId || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    openChat(item.chatSessionId);
  };
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <MessageSquare className="h-3.5 w-3.5" aria-hidden />
      From a chat with the {item.assistant}
      {own && (
        <Link href={`/admin/approvals?${LINKED_CHAT_PARAM}=${encodeURIComponent(item.chatSessionId ?? "")}`} onClick={openInDock} className="inline-flex items-center gap-0.5 font-medium text-foreground underline-offset-2 hover:underline">
          Open chat <ArrowUpRight className="h-3 w-3" aria-hidden />
        </Link>
      )}
    </p>
  );
}

function ResolvedLine({ item }: { item: ApprovalRow }) {
  if (item.status === "PENDING") return <>Requested {timeAgo(item.requestedAt)}</>;
  if (item.status === "PROPOSED") return <>Proposed {timeAgo(item.requestedAt)} · waiting for the requester</>;
  if (item.status === "EXPIRED") return <>Expired {item.resolvedAt ? timeAgo(item.resolvedAt) : ""}</>;
  const verb = item.status === "CANCELLED" ? "Cancelled by" : item.status === "REJECTED" ? "Rejected by" : "Resolved by";
  return (
    <>
      {verb} <span className="font-medium text-foreground">{item.resolvedBy ?? "—"}</span> · {item.resolvedAt ? timeAgo(item.resolvedAt) : "—"}
    </>
  );
}

export function ApprovalCard({
  item,
  currentUserId,
  onDecide,
  busy,
}: {
  item: ApprovalRow;
  currentUserId: string;
  onDecide: (item: ApprovalRow, decision: Decision, notes: string) => void;
  busy: boolean;
}) {
  const [notes, setNotes] = useState(item.notes ?? "");
  const hint = DECISION_HINTS[item.type];
  const pending = item.status === "PENDING";
  const showNotes = pending || (!CLOSED_BY_REQUESTER.has(item.status) && !!item.notes);
  // a denial's outcome is the reviewer's note: shown once, in the notes field
  const outcome = item.outcome && item.outcome !== item.notes ? item.outcome : null;

  return (
    <Card className="rounded-lg border bg-card shadow-sm">
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={cn("border-transparent bg-charcoal text-white", TYPE_BADGE[item.type])}>{labelize(item.type)}</Badge>
          <Badge variant="outline" className={AI_ACTION_STATUS_BADGE[item.status]}>{STATUS_LABEL[item.status] ?? labelize(item.status)}</Badge>
          <Badge variant="outline" className="gap-1 text-[11px]" title={item.submittedBy}>
            <Bot className="h-3 w-3" /> {item.requester ?? item.submittedBy}
          </Badge>
          <span className="ml-auto text-xs text-muted-foreground"><ResolvedLine item={item} /></span>
        </div>

        <div>
          <h3 className="text-sm font-semibold leading-snug">{item.title}</h3>
          {item.summary && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{readableResultText(item.summary)}</p>}
          <p className="mt-1 font-mono text-[10px] text-muted-foreground">ref: {item.refId}</p>
        </div>

        <ChatOrigin item={item} currentUserId={currentUserId} />

        {pending && hint && (
          <p className="rounded-md border border-bronze-100 bg-bronze-50/70 px-2.5 py-1.5 text-xs text-bronze-dark">
            {hint.approve} {hint.reject}
          </p>
        )}
        {item.status === "PROPOSED" && (
          <p className="rounded-md border border-dashed px-2.5 py-1.5 text-xs text-muted-foreground">
            The requester has not confirmed this change in the chat yet, so it cannot be approved here. It expires after 24 hours.
          </p>
        )}

        <RequestedChanges payload={item.payload} type={item.type} />

        {outcome && !pending && (
          <p className={cn("rounded-md border px-2.5 py-1.5 text-xs", item.status === "FAILED" ? "border-destructive/40 bg-destructive/5 text-destructive" : "text-muted-foreground")}>
            <span className="font-medium">{item.status === "FAILED" ? "Couldn't apply: " : item.status === "APPROVED" ? "Result: " : ""}</span>
            {readableResultText(outcome)}
          </p>
        )}

        <PayloadViewer payload={item.payload} type={item.type} />

        {showNotes && (
          <div className="grid gap-1.5">
            <label htmlFor={`notes-${item.id}`} className="text-xs font-medium text-muted-foreground">Reviewer notes</label>
            <Textarea
              id={`notes-${item.id}`}
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={pending ? "Optional note recorded with your decision (shown to the requester when you reject)" : "Notes recorded at resolution"}
              disabled={!pending}
            />
          </div>
        )}

        {pending && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="h-9 min-w-[110px] bg-bronze text-white hover:bg-bronze-dark"
              disabled={busy}
              onClick={() => onDecide(item, "APPROVE", notes)}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-9 min-w-[100px] border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive"
              disabled={busy}
              onClick={() => onDecide(item, "REJECT", notes)}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Reject
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
