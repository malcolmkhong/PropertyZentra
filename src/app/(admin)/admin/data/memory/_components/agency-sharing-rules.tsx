"use client";

/**
 * [INPUT]: depends on /api/admin/data/memory/sharing-rules GET/PATCH contracts and shared UI primitives
 * [OUTPUT]: exports AgencySharingRules — admin panel for agency sharing switches, per-agent proposal permission, membership assignment and audited reasons
 * [POS]: client island section of admin/data/memory; manages sharing rules only, never reads or displays memory fact values
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { Building2, Loader2, RefreshCw, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type AgencyRule = {
  id: string;
  name: string;
  memorySharingEnabled: boolean;
  members: Array<{ userId: string; name: string; email: string; role: string; canShareMemory: boolean }>;
};

type UnassignedAgent = { id: string; name: string; email: string; agency: string | null };
type Payload = { agencies?: AgencyRule[]; unassignedAgents?: UnassignedAgent[] };

export function AgencySharingRules() {
  const [agencies, setAgencies] = useState<AgencyRule[]>([]);
  const [unassigned, setUnassigned] = useState<UnassignedAgent[]>([]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignAgencyName, setAssignAgencyName] = useState("");
  const [assignCanShare, setAssignCanShare] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiJson<Payload>("/api/admin/data/memory/sharing-rules");
      setAgencies(data.agencies ?? []);
      setUnassigned(data.unassignedAgents ?? []);
      setAssignUserId((current) => (data.unassignedAgents?.some((agent) => agent.id === current) ? current : data.unassignedAgents?.[0]?.id ?? ""));
    } catch (e) {
      toast.error(errorMessage(e, "Could not load agency sharing rules"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function patchRule(key: string, body: Record<string, unknown>, success: string) {
    setBusy(key);
    try {
      await apiJson("/api/admin/data/memory/sharing-rules", {
        method: "PATCH",
        body: JSON.stringify({ ...body, reason }),
      });
      toast.success(success);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not update agency sharing rules"));
    } finally {
      setBusy(null);
    }
  }

  async function assignAgent(event: React.FormEvent) {
    event.preventDefault();
    if (!assignUserId || !assignAgencyName.trim()) return;
    await patchRule(`assign:${assignUserId}`, {
      action: "assignMember",
      userId: assignUserId,
      agencyName: assignAgencyName.trim(),
      canShareMemory: assignCanShare,
    }, "Agent assigned to agency");
    setAssignAgencyName("");
    setAssignCanShare(false);
  }

  return (
    <section className="rounded-lg border bg-muted/20 p-4" aria-label="Agency memory sharing rules">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold"><Building2 className="h-4 w-4" /> Agency memory sharing rules</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Agency sharing stays off until enabled. Only permitted agents can propose agency memory, and every agency write is audited.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh rules
        </Button>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Audit reason for rule changes</span>
          <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Approved agency rollout" aria-label="Sharing rule audit reason" />
        </label>
      </div>

      {!loading && agencies.length === 0 && (
        <p className="mt-4 rounded-md border bg-background p-3 text-sm text-muted-foreground">No agencies yet. Assign an approved agent below to create one.</p>
      )}

      <div className="mt-4 space-y-3">
        {agencies.map((agency) => (
          <div key={agency.id} className="rounded-md border bg-background p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">{agency.name}</p>
                <Badge variant={agency.memorySharingEnabled ? "default" : "secondary"} className="text-[10px]">
                  {agency.memorySharingEnabled ? "Sharing enabled" : "Sharing off"}
                </Badge>
                <span className="text-xs text-muted-foreground">{agency.members.length} member(s)</span>
              </div>
              <Button
                size="xs"
                variant={agency.memorySharingEnabled ? "outline" : "default"}
                disabled={busy === `agency:${agency.id}`}
                onClick={() => void patchRule(
                  `agency:${agency.id}`,
                  { action: "setAgencySharing", agencyId: agency.id, enabled: !agency.memorySharingEnabled },
                  agency.memorySharingEnabled ? `Agency sharing disabled for ${agency.name}` : `Agency sharing enabled for ${agency.name}`,
                )}
              >
                {busy === `agency:${agency.id}` && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                {agency.memorySharingEnabled ? "Disable sharing" : "Enable sharing"}
              </Button>
            </div>
            <ul className="mt-2 space-y-1.5">
              {agency.members.map((member) => (
                <li key={member.userId} className="flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs">
                  <span>
                    <span className="font-medium">{member.name}</span>
                    <span className="text-muted-foreground"> · {member.email} · {member.role}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant={member.canShareMemory ? "default" : "outline"} className="text-[10px]">
                      {member.canShareMemory ? "Can propose" : "Read only"}
                    </Badge>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={busy === `member:${member.userId}`}
                      onClick={() => void patchRule(
                        `member:${member.userId}`,
                        { action: "setMemberPermission", userId: member.userId, canShareMemory: !member.canShareMemory },
                        member.canShareMemory ? "Agency sharing permission revoked" : "Agency sharing permission granted",
                      )}
                    >
                      {busy === `member:${member.userId}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
                      {member.canShareMemory ? "Revoke permission" : "Grant permission"}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {unassigned.length > 0 && (
        <form className="mt-4 grid gap-2 rounded-md border bg-background p-3 sm:grid-cols-[1.2fr_1fr_auto_auto]" onSubmit={(event) => void assignAgent(event)}>
          <select
            className="h-9 rounded-md border bg-background px-3 text-sm"
            value={assignUserId}
            onChange={(event) => setAssignUserId(event.target.value)}
            aria-label="Unassigned approved agent"
          >
            {unassigned.map((agent) => (
              <option key={agent.id} value={agent.id}>{agent.name} ({agent.email})</option>
            ))}
          </select>
          <Input
            value={assignAgencyName}
            onChange={(event) => setAssignAgencyName(event.target.value)}
            placeholder="Agency name"
            aria-label="Agency name"
            list="agency-sharing-rule-names"
          />
          <datalist id="agency-sharing-rule-names">
            {agencies.map((agency) => <option key={agency.id} value={agency.name} />)}
          </datalist>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={assignCanShare} onChange={(event) => setAssignCanShare(event.target.checked)} />
            Can propose
          </label>
          <Button type="submit" size="sm" disabled={!assignUserId || !assignAgencyName.trim() || busy === `assign:${assignUserId}`}>
            <UserPlus className="h-3.5 w-3.5" /> Assign
          </Button>
        </form>
      )}
    </section>
  );
}
