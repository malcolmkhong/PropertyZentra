"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, formatDateTime, labelize } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { StatusTabs } from "@/components/shared/status-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Building2, CheckCircle2, XCircle, ShieldBan, ShieldCheck, Clock3, Inbox, CalendarClock } from "lucide-react";
import { cn } from "@/lib/core/utils";

type AgentRow = {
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
  licenseVerificationStatus: string;
  licenseVerificationCategory: string | null;
  licenseVerifiedAt: Date | string | null;
  licenseVerificationExpiresAt: Date | string | null;
  licenseVerifiedName: string | null;
  licenseVerifiedFirm: string | null;
  licenseVerifiedFirmNo: string | null;
  licenseVerifiedPhotoUrl: string | null;
  licenseVerificationReason: string | null;
  _count: { listings: number; inquiriesAsAgent: number; appointmentsAsAgent: number };
};

const STATUS_BADGE: Record<string, string> = {
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  SUSPENDED: "border-destructive/40 bg-destructive/10 text-destructive",
  REJECTED: "border-transparent bg-muted text-muted-foreground",
};

const VERIFICATION_BADGE: Record<string, string> = {
  VERIFIED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
  ERROR: "border-destructive/40 bg-destructive/10 text-destructive",
  UNVERIFIED: "border-transparent bg-muted text-muted-foreground",
};

const TABS = ["PENDING", "APPROVED", "SUSPENDED", "REJECTED"] as const;

export function AgentsManager({
  agents,
  counts,
}: {
  agents: AgentRow[];
  counts: Record<string, number>;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("PENDING");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [backfillBusy, setBackfillBusy] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<AgentRow | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [suspendTarget, setSuspendTarget] = useState<AgentRow | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => agents.filter((agent) => agent.agentStatus === tab), [agents, tab]);

  async function updateAgent(agent: AgentRow, action: string, note: string | undefined, successMessage: string) {
    setBusyId(agent.id);
    try {
      await apiJson(`/api/admin/agents/${agent.id}`, { method: "PATCH", body: JSON.stringify({ action, note }) }, "Action failed.");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Action failed."));
      return;
    } finally {
      setBusyId(null);
    }
    toast.success(successMessage);
    startTransition(() => router.refresh());
  }

  async function recheckLicense(agent: AgentRow) {
    setBusyId(agent.id);
    try {
      const response = await apiJson<{ result?: { status?: string; reason?: string | null } }>(
        `/api/admin/agents/${agent.id}/verify-license`,
        { method: "POST" },
        "LPEPH recheck failed.",
      );
      toast.success(`LPEPH verification: ${labelize(response.result?.status ?? "done")}`);
    } catch (error) {
      toast.error(apiErrorMessage(error, "LPEPH recheck failed."));
    } finally {
      setBusyId(null);
    }
    startTransition(() => router.refresh());
  }

  async function runBackfill() {
    if (!window.confirm("Recheck up to 10 approved agents against LPEPH? Previously verified snapshots are retained if LPEPH is unavailable.")) return;
    setBackfillBusy(true);
    try {
      const response = await apiJson<{
        summary?: { checked?: number; verified?: number; rejected?: number; errors?: number; skipped?: number };
      }>("/api/admin/agents/backfill-license-verification", { method: "POST", body: JSON.stringify({ limit: 10 }) }, "LPEPH backfill failed.");
      const s = response.summary ?? {};
      toast.success(`LPEPH backfill: checked ${s.checked ?? 0}, verified ${s.verified ?? 0}, rejected ${s.rejected ?? 0}, errors ${s.errors ?? 0}${s.skipped ? `, skipped ${s.skipped}` : ""}`);
    } catch (error) {
      toast.error(apiErrorMessage(error, "LPEPH backfill failed."));
    } finally {
      setBackfillBusy(false);
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-semibold tracking-tight">Agents</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Verify applications and manage agent accounts. Suspension revokes portal access and deactivates listings immediately.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={backfillBusy} onClick={() => void runBackfill()}>
          <ShieldCheck className="mr-1.5 h-4 w-4" /> {backfillBusy ? "Backfilling LPEPH..." : "Backfill LPEPH"}
        </Button>
      </div>

      <StatusTabs tabs={TABS} active={tab} onSelect={setTab} counts={counts} ariaLabel="Filter agents by lifecycle status" />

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
          {filtered.map((agent) => (
            <li key={agent.id} className={cn("rounded-lg border bg-card p-4", busyId === agent.id && "opacity-60")}>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{agent.name}</p>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[agent.agentStatus] ?? ""}`}>
                      {labelize(agent.agentStatus)}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {agent.role}
                    </Badge>
                    <Badge variant="outline" className={`text-[10px] ${VERIFICATION_BADGE[agent.licenseVerificationStatus] ?? ""}`}>
                      LPEPH {labelize(agent.licenseVerificationStatus)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{agent.email}{agent.phone ? ` · ${agent.phone}` : ""}</p>
                  <div className="mt-2 grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
                    <p><span className="font-medium text-foreground">Agency:</span> {agent.agency ?? "—"}</p>
                    <p><span className="font-medium text-foreground">License:</span> {agent.license ?? "—"}</p>
                    <p><span className="font-medium text-foreground">LPEPH profile:</span> {agent.licenseVerifiedName ?? "—"}</p>
                    <p><span className="font-medium text-foreground">LPEPH firm:</span> {agent.licenseVerifiedFirm ?? "—"}{agent.licenseVerifiedFirmNo ? ` · ${agent.licenseVerifiedFirmNo}` : ""}</p>
                    <p><span className="font-medium text-foreground">LPEPH checked:</span> {agent.licenseVerifiedAt ? formatDate(agent.licenseVerifiedAt) : "—"}</p>
                    <p><span className="font-medium text-foreground">LPEPH expires:</span> {agent.licenseVerificationExpiresAt ? formatDate(agent.licenseVerificationExpiresAt) : "—"}</p>
                    <p><span className="font-medium text-foreground">Applied:</span> {agent.agentAppliedAt ? formatDate(agent.agentAppliedAt) : "—"}</p>
                    <p><span className="font-medium text-foreground">Reviewed:</span> {agent.agentReviewedAt ? formatDateTime(agent.agentReviewedAt) : "—"}</p>
                  </div>
                  {agent.licenseVerificationReason && (
                    <p className="mt-2 max-w-prose text-xs text-destructive">LPEPH note: {agent.licenseVerificationReason}</p>
                  )}
                  {agent.bio && <p className="mt-2 max-w-prose text-xs text-muted-foreground">{agent.bio.slice(0, 220)}{agent.bio.length > 220 ? "…" : ""}</p>}
                  {agent.agentStatus === "REJECTED" && agent.agentReviewNote && (
                    <p className="mt-2 max-w-prose text-xs text-destructive">Last rejection note: {agent.agentReviewNote}</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" /> {agent._count.listings} listings</span>
                    <span className="inline-flex items-center gap-1"><Inbox className="h-3.5 w-3.5" /> {agent._count.inquiriesAsAgent} enquiries</span>
                    <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> {agent._count.appointmentsAsAgent} viewings</span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  {agent.license && agent.licenseVerificationCategory && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === agent.id}
                      onClick={() => void recheckLicense(agent)}
                    >
                      <ShieldCheck className="mr-1.5 h-4 w-4" /> Recheck LPEPH
                    </Button>
                  )}
                  {agent.agentStatus === "PENDING" && (
                    <>
                      <Button
                        size="sm"
                        className="bg-bronze text-white hover:bg-bronze-dark"
                        disabled={busyId === agent.id}
                        onClick={() => updateAgent(agent, "approve", undefined, `${agent.name} is now an approved agent`)}
                      >
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === agent.id}
                        onClick={() => {
                          setRejectNote("");
                          setRejectTarget(agent);
                        }}
                      >
                        <XCircle className="mr-1.5 h-4 w-4" /> Reject
                      </Button>
                    </>
                  )}
                  {agent.agentStatus === "APPROVED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive"
                      disabled={busyId === agent.id}
                      onClick={() => setSuspendTarget(agent)}
                    >
                      <ShieldBan className="mr-1.5 h-4 w-4" /> Suspend
                    </Button>
                  )}
                  {agent.agentStatus === "SUSPENDED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === agent.id}
                      onClick={() => updateAgent(agent, "reinstate", undefined, `${agent.name} reinstated`)}
                    >
                      <ShieldCheck className="mr-1.5 h-4 w-4" /> Reinstate
                    </Button>
                  )}
                  {agent.agentStatus === "REJECTED" && (
                    <Button
                      size="sm"
                      className="bg-bronze text-white hover:bg-bronze-dark"
                      disabled={busyId === agent.id}
                      onClick={() => updateAgent(agent, "approve", undefined, `${agent.name} is now an approved agent`)}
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
              onChange={(event) => setRejectNote(event.target.value)}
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
                  if (target) void updateAgent(target, "reject", rejectNote.trim() || undefined, "Application rejected");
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
                  if (target) void updateAgent(target, "suspend", undefined, "Agent suspended and listings deactivated");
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
