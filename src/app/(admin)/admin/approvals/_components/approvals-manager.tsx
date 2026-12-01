"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bot, Check, ClipboardCheck, Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageGuide } from "@/components/shared/page-guide";
import { timeAgo, labelize } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ApprovalRow = {
  id: string;
  type: string;
  refId: string;
  title: string;
  summary: string | null;
  payload: string | null;
  submittedBy: string;
  source: string;
  status: string;
  notes: string | null;
  requestedAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
};

const TYPES = ["PROPERTY", "PROJECT", "BLOG", "NEWS", "TRANSACTION", "MARKET_DATA", "AI_ACTION"];

const HINTS: Record<string, { approve: string; reject: string }> = {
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
    approve: "Approving executes the AI's requested action immediately and reports the result to the requester.",
    reject: "Rejecting cancels the request — nothing is executed.",
  },
};

const STATUS_BADGE: Record<string, string> = {
  PENDING: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  APPROVED: "border-transparent bg-emerald-700 text-white",
  REJECTED: "border-transparent bg-muted text-muted-foreground",
};

const TYPE_BADGE: Record<string, string> = {
  AI_ACTION: "border-transparent bg-bronze text-charcoal",
};

function PayloadViewer({ payload, type }: { payload: string | null; type: string }) {
  const [open, setOpen] = useState(false);
  if (type !== "AI_ACTION" || !payload) return null;
  let pretty = payload;
  try { pretty = JSON.stringify(JSON.parse(payload), null, 2); } catch { /* keep raw */ }
  return (
    <div className="rounded-md border bg-muted/40">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        aria-expanded={open}
      >
        Technical details — exact tool request (raw, unmodified)
        <span>{open ? "−" : "+"}</span>
      </button>
      {open && (
        <pre className="max-h-56 overflow-auto scrollbar-thin border-t px-3 py-2 font-mono text-[11px] leading-relaxed">{pretty}</pre>
      )}
    </div>
  );
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function ApprovalCard({
  item,
  onAction,
  busy,
}: {
  item: ApprovalRow;
  onAction: (item: ApprovalRow, action: "APPROVE" | "REJECT", notes: string) => void;
  busy: boolean;
}) {
  const [notes, setNotes] = useState(item.notes ?? "");
  const hint = HINTS[item.type];
  const resolved = item.status !== "PENDING";

  return (
    <Card className="rounded-lg border bg-card shadow-sm">
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={cn("border-transparent bg-charcoal text-white", TYPE_BADGE[item.type])}>{labelize(item.type)}</Badge>
          <Badge variant="outline" className={STATUS_BADGE[item.status]}>{labelize(item.status)}</Badge>
          <Badge variant="outline" className="gap-1 font-mono text-[11px]">
            <Bot className="h-3 w-3" /> {item.submittedBy}
          </Badge>
          <span className="ml-auto text-xs text-muted-foreground">
            {resolved ? (
              <>
                Resolved by <span className="font-medium text-foreground">{item.resolvedBy ?? "—"}</span> · {item.resolvedAt ? timeAgo(item.resolvedAt) : "—"}
              </>
            ) : (
              <>Requested {timeAgo(item.requestedAt)}</>
            )}
          </span>
        </div>

        <div>
          <h3 className="text-sm font-semibold leading-snug">{item.title}</h3>
          {item.summary && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.summary}</p>}
          <p className="mt-1 font-mono text-[10px] text-muted-foreground">ref: {item.refId}</p>
        </div>

        {!resolved && hint && (
          <p className="rounded-md border border-bronze-100 bg-bronze-50/70 px-2.5 py-1.5 text-xs text-bronze-dark">
            {hint.approve} {hint.reject}
          </p>
        )}

        <PayloadViewer payload={item.payload} type={item.type} />

        <div className="grid gap-1.5">
          <label htmlFor={`notes-${item.id}`} className="text-xs font-medium text-muted-foreground">Reviewer notes</label>
          <Textarea
            id={`notes-${item.id}`}
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={resolved ? "Notes recorded at resolution" : "Optional note recorded with your decision"}
            disabled={resolved}
          />
        </div>

        {!resolved && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="h-9 min-w-[110px] bg-bronze text-white hover:bg-bronze-dark"
              disabled={busy}
              onClick={() => onAction(item, "APPROVE", notes)}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-9 min-w-[100px] border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive"
              disabled={busy}
              onClick={() => onAction(item, "REJECT", notes)}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Reject
            </Button>
            {hint && <span className="text-xs text-muted-foreground" aria-hidden>{hint.reject}</span>}
          </div>
        )}

        {resolved && item.notes && (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Notes:</span> {item.notes}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function ApprovalsManager({
  initialItems,
  initialCounts,
}: {
  initialItems: ApprovalRow[];
  initialCounts: Record<string, number>;
}) {
  const [tab, setTab] = useState("PENDING");
  const [type, setType] = useState("ALL");
  const [items, setItems] = useState<ApprovalRow[]>(initialItems);
  const [counts, setCounts] = useState<Record<string, number>>(initialCounts);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const mounted = useRef(false);

  const load = useCallback(async (status: string, t: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status, pageSize: "100" });
      if (t !== "ALL") qs.set("type", t);
      const data = await apiJson<{ items: ApprovalRow[]; counts: Record<string, number> }>(`/api/admin/approvals?${qs.toString()}`);
      setItems(data.items);
      setCounts(data.counts);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load approvals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    load(tab, type);
  }, [tab, type, load]);

  const refresh = useCallback(() => load(tab, type), [load, tab, type]);

  async function decide(item: ApprovalRow, action: "APPROVE" | "REJECT", notes: string) {
    setBusyId(item.id);
    try {
      await apiJson(`/api/admin/approvals/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, notes: notes.trim() || undefined }),
      });
      toast.success(
        action === "APPROVE"
          ? `Approved: ${item.title} — side effects applied where applicable`
          : `Rejected: ${item.title}`,
      );
      await refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Decision failed";
      if (msg.toLowerCase().includes("already")) {
        toast.warning(msg, { description: "The approval was resolved elsewhere — list refreshed." });
        await refresh();
      } else {
        toast.error(msg);
      }
    } finally {
      setBusyId(null);
    }
  }

  const renderCards = (rows: ApprovalRow[]) => {
    if (loading) {
      return (
        <div className="flex items-center justify-center rounded-lg border border-dashed bg-card py-14 text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading approvals...
        </div>
      );
    }
    if (rows.length === 0) {
      return (
        <EmptyState
          icon={ClipboardCheck}
          title={tab === "PENDING" ? "Nothing pending" : tab === "APPROVED" ? "No approved items yet" : "No rejected items yet"}
          description={
            tab === "PENDING"
              ? "AI-generated listings, articles and data batches will queue here for review."
              : "Resolved decisions will appear here with their reviewer and outcome."
          }
        />
      );
    }
    return (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {rows.map((item) => (
          <ApprovalCard key={item.id} item={item} onAction={decide} busy={busyId === item.id} />
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <PageGuide
        storageKey="approvals"
        step={4}
        pipelineSteps={["Research Sources", "Copilots", "Workflows", "Approval Center", "Published content"]}
        intro="Nothing the AI produces goes live until a human approves it here — this is the safety gate of the whole automation pipeline."
        entries={[
          { q: "What does this page do?", a: "Every draft the copilots and workflows create — plus every action an AI assistant requests in chat (Ai Action cards) — queues here. Approve applies the real side effect; Reject archives the item with no changes." },
          { q: "What exactly happens when I approve?", a: "It depends on the type — the coloured hint on each card states the exact effect (e.g. a Blog approval publishes the article immediately; a Property approval activates and verifies the listing; an Ai Action runs the requested tool right away and reports the result back to the requester's chat)." },
          { q: "Who submitted each request?", a: "The badge next to the type shows the requester (copilot key or user name). AI chat actions always show who asked for them — you are approving a person's request, not just a machine's." },
          { q: "Can I leave a note?", a: "Yes — the reviewer note is stored with the decision and shown to the requester where applicable. Every decision is also recorded in the audit trail." },
          { q: "Technical details section?", a: "Ai Action cards can expand to the exact raw tool request (unmodified JSON) — useful for auditing precisely what will run before you approve it." },
        ]}
        next={{ text: "Approved content goes live automatically — see what visitors see.", href: "/admin/ai", label: "Back to AI Overview" }}
      />

      {/* Header chips */}
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={cn(STATUS_BADGE.PENDING)}>Pending: {counts.PENDING ?? 0}</Badge>
        <Badge variant="outline" className={cn(STATUS_BADGE.APPROVED)}>Approved: {counts.APPROVED ?? 0}</Badge>
        <Badge variant="outline" className={cn(STATUS_BADGE.REJECTED)}>Rejected: {counts.REJECTED ?? 0}</Badge>
        <div className="ml-auto flex items-center gap-2">
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="h-9 w-44" aria-label="Filter by type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All types</SelectItem>
              {TYPES.map((t) => (
                <SelectItem key={t} value={t}>{labelize(t)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" className="h-9" onClick={refresh} disabled={loading}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Approval status tabs">
          <TabsTrigger value="PENDING">Pending</TabsTrigger>
          <TabsTrigger value="APPROVED">Approved</TabsTrigger>
          <TabsTrigger value="REJECTED">Rejected</TabsTrigger>
        </TabsList>
        <TabsContent value="PENDING" className="mt-2">{renderCards(items)}</TabsContent>
        <TabsContent value="APPROVED" className="mt-2">{renderCards(items)}</TabsContent>
        <TabsContent value="REJECTED" className="mt-2">{renderCards(items)}</TabsContent>
      </Tabs>
    </div>
  );
}
