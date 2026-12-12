"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ClipboardCheck, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { FilterSelect, valueOptions } from "@/components/admin/filter-select";
import { EmptyState } from "@/components/shared/empty-state";
import { AI_PIPELINE_STEPS, PageGuide } from "@/components/shared/page-guide";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER, labelize } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import { AI_ACTION_STATUS_BADGE } from "@/lib/core/status-badges";
import { ApprovalCard, STATUS_LABEL, type ApprovalRow, type Decision } from "./approval-card";

const APPROVAL_TYPES = ["PROPERTY", "PROJECT", "BLOG", "NEWS", "TRANSACTION", "MARKET_DATA", "AI_ACTION"];

type StatusTab = { value: string; label: string; empty: string };

const STATUS_TABS: StatusTab[] = [
  { value: "PENDING", label: "Pending", empty: "Nothing pending" },
  { value: "APPROVED", label: "Approved", empty: "No approved items yet" },
  { value: "FAILED", label: "Failed", empty: "No failed actions" },
  { value: "REJECTED", label: "Rejected", empty: "No rejected items yet" },
  { value: ALL_FILTER, label: "All", empty: "Nothing here yet" },
];

/** Chat cards nobody submitted to the queue — shown only with "Show drafts". */
const DRAFT_TABS: StatusTab[] = [
  { value: "PROPOSED", label: "Drafts in chat", empty: "No unconfirmed chat drafts" },
  { value: "CANCELLED", label: "Cancelled", empty: "Nothing cancelled" },
  { value: "EXPIRED", label: "Expired", empty: "Nothing expired" },
];

const COUNT_CHIPS = ["PENDING", "APPROVED", "FAILED", "REJECTED"];
const DRAFT_COUNT_CHIPS = ["PROPOSED", "CANCELLED", "EXPIRED"];

export function ApprovalsManager({
  initialItems,
  initialCounts,
  currentUserId,
}: {
  initialItems: ApprovalRow[];
  initialCounts: Record<string, number>;
  currentUserId: string;
}) {
  const [statusTab, setStatusTab] = useState("PENDING");
  const [typeFilter, setTypeFilter] = useState(ALL_FILTER);
  const [showDrafts, setShowDrafts] = useState(false);
  const [items, setItems] = useState<ApprovalRow[]>(initialItems);
  const [counts, setCounts] = useState<Record<string, number>>(initialCounts);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // the server already rendered the first list (PENDING, all types) — skip the initial fetch
  const hasMounted = useRef(false);

  const load = useCallback(async (status: string, type: string, drafts: boolean) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status, pageSize: "100" });
      if (type !== ALL_FILTER) params.set("type", type);
      if (drafts) params.set("drafts", "1");
      const data = await apiJson<{ items: ApprovalRow[]; counts: Record<string, number> }>(`/api/admin/approvals?${params.toString()}`);
      setItems(data.items);
      setCounts(data.counts);
    } catch (e) {
      toast.error(errorMessage(e, "Failed to load approvals"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hasMounted.current) { hasMounted.current = true; return; }
    load(statusTab, typeFilter, showDrafts);
  }, [statusTab, typeFilter, showDrafts, load]);

  const refresh = useCallback(() => load(statusTab, typeFilter, showDrafts), [load, statusTab, typeFilter, showDrafts]);

  function toggleDrafts(on: boolean) {
    setShowDrafts(on);
    if (!on && DRAFT_TABS.some((tab) => tab.value === statusTab)) setStatusTab("PENDING");
  }

  async function decide(item: ApprovalRow, decision: Decision, notes: string) {
    setBusyId(item.id);
    try {
      const { item: outcome } = await apiJson<{ item: { status: string; summary: string } }>(`/api/admin/approvals/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: decision, notes: notes.trim() || undefined }),
      });
      if (outcome.status === "FAILED") {
        toast.error(`Approved, but it failed: ${item.title}`, { description: outcome.summary });
      } else {
        toast.success(
          decision === "APPROVE"
            ? `Approved: ${item.title} — side effects applied where applicable`
            : `Rejected: ${item.title}`,
        );
      }
      await refresh();
    } catch (e) {
      const message = errorMessage(e, "Decision failed");
      if (/already|not been submitted/i.test(message)) {
        toast.warning(message, { description: "The request was handled elsewhere — list refreshed." });
        await refresh();
      } else {
        toast.error(message);
      }
    } finally {
      setBusyId(null);
    }
  }

  const tabs = showDrafts ? [...STATUS_TABS, ...DRAFT_TABS] : STATUS_TABS;

  const renderCards = () => {
    if (loading) {
      return (
        <div className="flex items-center justify-center rounded-lg border border-dashed bg-card py-14 text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading approvals...
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <EmptyState
          icon={ClipboardCheck}
          title={tabs.find((tab) => tab.value === statusTab)?.empty ?? "Nothing here"}
          description={
            statusTab === "PENDING"
              ? "AI-generated listings, articles, data batches and assistant requests that need approval queue here."
              : "Resolved decisions will appear here with their reviewer and outcome."
          }
        />
      );
    }
    return (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {items.map((item) => (
          <ApprovalCard key={item.id} item={item} currentUserId={currentUserId} onDecide={decide} busy={busyId === item.id} />
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <PageGuide
        storageKey="approvals"
        step={4}
        pipelineSteps={AI_PIPELINE_STEPS}
        intro="Nothing the AI produces goes live until a human approves it here — this is the safety gate of the whole automation pipeline."
        entries={[
          { q: "What does this page do?", a: "Every draft the copilots and workflows create — plus every change an AI assistant prepared in chat that needs approval (Ai Action cards) — queues here. Approve applies the real side effect; Reject archives the item with no changes." },
          { q: "What exactly happens when I approve?", a: "It depends on the type — the coloured hint on each card states the exact effect (e.g. a Blog approval publishes the article immediately; a Property approval activates and verifies the listing; an Ai Action runs the requested tool right away and shows the result on the requester's chat card)." },
          { q: "Who submitted each request?", a: "The badge next to the type shows the requester (the person or copilot name; hover for the raw id) and, for AI actions, which assistant they used. You are approving a person's request, not just a machine's." },
          { q: "Can I decide in the chat instead?", a: "Yes — in the Console Assistant, requests that need approval show Approve and Deny on the card. It is the same decision with the same audit trail; whoever decides first wins, the other sees it as already resolved." },
          { q: "What are drafts in chat?", a: "Changes an assistant prepared that the requester has not confirmed yet, or cancelled, or let expire (after 24 hours). Turn on Show drafts to see them; they cannot be approved here." },
          { q: "Can I leave a note?", a: "Yes — the reviewer note is stored with the decision and shown to the requester on their chat card when you reject. Every decision is also recorded in the audit trail." },
          { q: "Technical details section?", a: "Ai Action cards can expand to the exact raw tool request (unmodified JSON) — useful for auditing precisely what will run before you approve it." },
        ]}
        next={{ text: "Approved content goes live automatically — see what visitors see.", href: "/admin/ai", label: "Back to AI Overview" }}
      />

      {/* Header chips */}
      <div className="flex flex-wrap items-center gap-2">
        {(showDrafts ? [...COUNT_CHIPS, ...DRAFT_COUNT_CHIPS] : COUNT_CHIPS).map((status) => (
          <Badge key={status} variant="outline" className={AI_ACTION_STATUS_BADGE[status]}>{STATUS_LABEL[status]}: {counts[status] ?? 0}</Badge>
        ))}
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Switch id="approvals-show-drafts" checked={showDrafts} onCheckedChange={toggleDrafts} />
            <Label htmlFor="approvals-show-drafts" className="text-xs font-medium">Show drafts</Label>
          </div>
          <FilterSelect
            value={typeFilter}
            onValueChange={setTypeFilter}
            allLabel="All types"
            options={valueOptions(APPROVAL_TYPES, labelize)}
            ariaLabel="Filter by type"
            triggerClassName="h-9 w-44"
          />
          <Button variant="outline" size="sm" className="h-9" onClick={refresh} disabled={loading}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Refresh
          </Button>
        </div>
      </div>

      <Tabs value={statusTab} onValueChange={setStatusTab}>
        <TabsList aria-label="Approval status tabs" className="h-auto flex-wrap">
          {tabs.map((tab) => <TabsTrigger key={tab.value} value={tab.value}>{tab.label}</TabsTrigger>)}
        </TabsList>
        {tabs.map((tab) => <TabsContent key={tab.value} value={tab.value} className="mt-2">{renderCards()}</TabsContent>)}
      </Tabs>
    </div>
  );
}
