"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, formatDateTime, labelize } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Building2, CheckCircle2, XCircle, ShieldBan, ShieldCheck, Clock3, Inbox, CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";

type Row = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  status: string;
  agentStatus: string;
  agency: string | null;
  license: string | null;
  bio: string | null;
  agentAppliedAt: Date | string | null;
  agentReviewedAt: Date | string | null;
  agentReviewNote: string | null;
  _count: { listings: number; inquiriesAsAgent: number; appointmentsAsAgent: number };
};

const STATUS_BADGE: Record<string, string> = {
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  SUSPENDED: "border-destructive/40 bg-destructive/10 text-destructive",
  REJECTED: "border-transparent bg-muted text-muted-foreground",
};

const TABS = ["PENDING", "APPROVED", "SUSPENDED", "REJECTED"] as const;

export function AgentsManager({
  agents,
  counts,
}: {
  agents: Row[];
  counts: Record<string, number>;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("PENDING");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Row | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [suspendTarget, setSuspendTarget] = useState<Row | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => agents.filter((a) => a.agentStatus === tab), [agents, tab]);

  async function action(agent: Row, act: string, note?: string, successMsg?: string) {
    setBusyId(agent.id);
    const res = await fetch(`/api/admin/agents/${agent.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: act, note }),
    });
    const data = await res.json().catch(() => null);
    setBusyId(null);
    if (!res.ok) {
      toast.error(data?.error || "Action failed.");
      return;
    }
    toast.success(successMsg ?? `Agent ${act}d`);
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Agents</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Verify applications and manage agent accounts. Suspension revokes portal access and deactivates listings immediately.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter agents by lifecycle status">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              tab === t ? "border-charcoal bg-charcoal text-white" : "border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            {labelize(t)} ({counts[t] ?? 0})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border bg-card px-6 py-14 text-center">
          <p className="font-medium">
            {tab === "PENDING" ? "No applications waiting" : `No ${labelize(tab).toLowerCase()} agents`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {tab === "PENDING" ? "New agent applications will appear here for verification." : "Switch tabs to see other lifecycle stages."}
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filtered.map((a) => (
            <li key={a.id} className={cn("rounded-lg border bg-card p-4", busyId === a.id && "opacity-60")}>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{a.name}</p>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[a.agentStatus] ?? ""}`}>
                      {labelize(a.agentStatus)}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {a.role}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{a.email}{a.phone ? ` · ${a.phone}` : ""}</p>
                  <div className="mt-2 grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
                    <p><span className="font-medium text-foreground">Agency:</span> {a.agency ?? "—"}</p>
                    <p><span className="font-medium text-foreground">License:</span> {a.license ?? "—"}</p>
                    <p><span className="font-medium text-foreground">Applied:</span> {a.agentAppliedAt ? formatDate(a.agentAppliedAt) : "—"}</p>
                    <p><span className="font-medium text-foreground">Reviewed:</span> {a.agentReviewedAt ? formatDateTime(a.agentReviewedAt) : "—"}</p>
                  </div>
                  {a.bio && <p className="mt-2 max-w-prose text-xs text-muted-foreground">{a.bio.slice(0, 220)}{a.bio.length > 220 ? "…" : ""}</p>}
                  {a.agentStatus === "REJECTED" && a.agentReviewNote && (
                    <p className="mt-2 max-w-prose text-xs text-destructive">Last rejection note: {a.agentReviewNote}</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" /> {a._count.listings} listings</span>
                    <span className="inline-flex items-center gap-1"><Inbox className="h-3.5 w-3.5" /> {a._count.inquiriesAsAgent} enquiries</span>
                    <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> {a._count.appointmentsAsAgent} viewings</span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  {a.agentStatus === "PENDING" && (
                    <>
                      <Button
                        size="sm"
                        className="bg-bronze text-white hover:bg-bronze-dark"
                        disabled={busyId === a.id}
                        onClick={() => action(a, "approve", undefined, `${a.name} is now an approved agent`)}
                      >
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === a.id}
                        onClick={() => {
                          setRejectNote("");
                          setRejectTarget(a);
                        }}
                      >
                        <XCircle className="mr-1.5 h-4 w-4" /> Reject
                      </Button>
                    </>
                  )}
                  {a.agentStatus === "APPROVED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive"
                      disabled={busyId === a.id}
                      onClick={() => setSuspendTarget(a)}
                    >
                      <ShieldBan className="mr-1.5 h-4 w-4" /> Suspend
                    </Button>
                  )}
                  {a.agentStatus === "SUSPENDED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === a.id}
                      onClick={() => action(a, "reinstate", undefined, `${a.name} reinstated`)}
                    >
                      <ShieldCheck className="mr-1.5 h-4 w-4" /> Reinstate
                    </Button>
                  )}
                  {a.agentStatus === "REJECTED" && (
                    <Button
                      size="sm"
                      className="bg-bronze text-white hover:bg-bronze-dark"
                      disabled={busyId === a.id}
                      onClick={() => action(a, "approve", undefined, `${a.name} is now an approved agent`)}
                    >
                      <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve now
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* reject dialog */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Reject application">
          <div className="w-full max-w-md rounded-lg border bg-card p-5 shadow-lg">
            <h3 className="font-serif text-base font-semibold">Reject {rejectTarget.name}&rsquo;s application?</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              The applicant will see your note and can submit a new application.
            </p>
            <Textarea
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Reason (optional but recommended) — e.g. license could not be verified…"
              className="mt-3"
              aria-label="Rejection note"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setRejectTarget(null)}>Cancel</Button>
              <Button
                size="sm"
                className="bg-destructive text-white hover:bg-destructive/90"
                disabled={busyId === rejectTarget.id}
                onClick={() => {
                  const target = rejectTarget;
                  setRejectTarget(null);
                  if (target) void action(target, "reject", rejectNote.trim() || undefined, "Application rejected");
                }}
              >
                <XCircle className="mr-1.5 h-4 w-4" /> Reject
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* suspend confirm */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Suspend agent">
          <div className="w-full max-w-md rounded-lg border bg-card p-5 shadow-lg">
            <h3 className="inline-flex items-center gap-2 font-serif text-base font-semibold">
              <Clock3 className="h-4 w-4 text-bronze" /> Suspend {suspendTarget.name}&rsquo;s agent account?
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Portal access is revoked immediately and all their listings are deactivated. Their enquiry and viewing history is preserved and can be restored on re-instatement.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setSuspendTarget(null)}>Cancel</Button>
              <Button
                size="sm"
                className="bg-destructive text-white hover:bg-destructive/90"
                disabled={busyId === suspendTarget.id}
                onClick={() => {
                  const target = suspendTarget;
                  setSuspendTarget(null);
                  if (target) void action(target, "suspend", undefined, "Agent suspended and listings deactivated");
                }}
              >
                <ShieldBan className="mr-1.5 h-4 w-4" /> Suspend agent
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
