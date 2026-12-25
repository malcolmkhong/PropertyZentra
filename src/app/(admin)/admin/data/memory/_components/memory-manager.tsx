"use client";

/**
 * [INPUT]: depends on /api/admin/data/memory list/detail/edit/delete/consolidate, metrics, sharing-rules and revision contracts plus shared UI primitives
 * [OUTPUT]: exports MemoryManager with agency sharing rules, aggregate metrics, searchable masked list, CSV export and reason-gated detail with masked revision timeline
 * [POS]: client island of admin/data/memory; never shows fact values before a reason-gated detail read and renders revisions as masked snapshots
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Admin memory governance: aggregate metrics, masked searchable list, reason-gated detail with masked revision timeline, edit, delete, consolidate and CSV export.
 */
import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDate } from "@/lib/core/format";
import { AgencySharingRules } from "./agency-sharing-rules";

type MemoryRow = {
  id: string;
  scopeType: string;
  scopeId: string | null;
  namespace: string;
  key: string;
  valueMasked: string;
  status: string;
  sourceType: string;
  confidence: number;
  updatedAt: string;
};

type MemoryRevision = {
  id: string;
  revision: number;
  action: string;
  status: string;
  key: string;
  valueMasked: string;
  reason: string | null;
  actorType: string;
  actorId: string | null;
  createdAt: string;
};

type MemoryDetail = MemoryRow & { value: string; revisions?: MemoryRevision[] };
type MemoryPayload = { memories?: MemoryRow[]; total?: number; page?: number; pageSize?: number };

type MemoryMetrics = {
  available: boolean;
  note: string | null;
  windowDays: number;
  facts: { total: number | null; active: number | null; staleRatio: number | null };
  extraction: { proposed: number | null; confirmed: number | null; acceptanceRate: number | null };
  conflicts: { conflicts: number | null; writes: number | null; conflictRate: number | null };
  retrieval: { events: number | null; averageTokensPerEvent: number | null; tokenCap: number; sampled: boolean; feedbackRelevant: number | null; feedbackNotRelevant: number | null; hitRate: number | null };
  shadow: { decisions: number | null; wouldActivate: number | null; currentActivated: number | null; agreementRate: number | null };
  eval: { ranAt: string | null; total: number | null; passed: number | null; passRate: number | null };
};

function percent(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

const PAGE_SIZE = 25;
const SCOPE_TYPES = ["", "MEMBER", "INVESTOR", "AGENT", "AGENCY", "ADMIN_PERSONAL", "PLATFORM_WORK"];

export function MemoryManager() {
  const [rows, setRows] = useState<MemoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [scopeType, setScopeType] = useState("");
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [selected, setSelected] = useState<MemoryDetail | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [consolidating, setConsolidating] = useState(false);
  const [metrics, setMetrics] = useState<MemoryMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const queryParams = useCallback(() => {
    const params = new URLSearchParams();
    if (appliedSearch.trim()) params.set("search", appliedSearch.trim());
    if (scopeType) params.set("scopeType", scopeType);
    if (status) params.set("status", status);
    return params;
  }, [appliedSearch, scopeType, status]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = queryParams();
      params.set("page", String(page));
      params.set("pageSize", String(PAGE_SIZE));
      const [data, metricsData] = await Promise.all([
        apiJson<MemoryPayload>(`/api/admin/data/memory?${params.toString()}`),
        apiJson<{ metrics?: MemoryMetrics }>("/api/admin/data/memory/metrics?days=30").catch(() => null),
      ]);
      setRows(data.memories ?? []);
      setTotal(data.total ?? 0);
      setMetrics(metricsData?.metrics ?? null);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load memory records"));
    } finally {
      setLoading(false);
    }
  }, [page, queryParams]);

  useEffect(() => { void load(); }, [load]);

  function applySearch() {
    setAppliedSearch(search);
    setPage(1);
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const params = queryParams();
      params.set("format", "csv");
      const response = await fetch(`/api/admin/data/memory?${params.toString()}`);
      if (!response.ok) throw new Error(`Export failed (${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "propertyzentra-memory-governance.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Memory export downloaded");
    } catch (e) {
      toast.error(errorMessage(e, "Could not export memory"));
    } finally {
      setExporting(false);
    }
  }

  async function open(row: MemoryRow) {
    try {
      if (reason.trim().length < 4) throw new Error("Enter a support reason first");
      const result = await apiJson<{ ok: boolean; memory?: MemoryDetail; error?: string }>("/api/admin/data/memory", {
        method: "POST",
        body: JSON.stringify({ id: row.id, reason }),
      });
      if (!result.ok || !result.memory) throw new Error(result.error ?? "Could not open memory");
      setSelected(result.memory);
      setDraft(result.memory.value);
    } catch (e) {
      toast.error(errorMessage(e, "Could not open memory"));
    }
  }

  async function save() {
    if (!selected) return;
    try {
      const result = await apiJson<{ ok: boolean; error?: string }>("/api/admin/data/memory", {
        method: "PATCH",
        body: JSON.stringify({ id: selected.id, reason, value: JSON.parse(draft) }),
      });
      if (!result.ok) throw new Error(result.error ?? "Could not update memory");
      toast.success("Memory updated and audited");
      setSelected(null);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not update memory"));
    }
  }

  async function forget() {
    if (!selected) return;
    try {
      const result = await apiJson<{ ok: boolean; error?: string }>("/api/admin/data/memory", {
        method: "DELETE",
        body: JSON.stringify({ id: selected.id, reason }),
      });
      if (!result.ok) throw new Error(result.error ?? "Could not delete memory");
      toast.success("Memory deleted and audited");
      setSelected(null);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete memory"));
    }
  }

  async function consolidate() {
    if (!selected) return;
    setConsolidating(true);
    try {
      const result = await apiJson<{ ok: boolean; error?: string; candidates?: number }>("/api/admin/data/memory/consolidate", {
        method: "POST",
        body: JSON.stringify({ memoryId: selected.id, reason }),
      });
      if (!result.ok) throw new Error(result.error ?? "Could not consolidate memory");
      toast.success(`Consolidation checked ${result.candidates ?? 0} candidate(s)`);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not consolidate memory"));
    } finally {
      setConsolidating(false);
    }
  }

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Memory Governance</h1>
          <p className="text-sm text-muted-foreground">Private, scoped memory records. Detail access requires a reason and writes an audit event.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => void exportCsv()} disabled={exporting || total === 0}>
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export CSV
          </Button>
        </div>
      </div>

      <AgencySharingRules />

      {metrics && (
        <section className="rounded-lg border bg-muted/20 p-4" aria-label="Memory metrics">
          {!metrics.available ? (
            <p className="text-sm text-muted-foreground">{metrics.note ?? "Memory metrics are unavailable."}</p>
          ) : (
            <>
              <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Last {metrics.windowDays} days · aggregate metrics (no fact values)</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-md border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Facts</p>
                  <p className="text-lg font-semibold">{metrics.facts.active ?? "—"} active / {metrics.facts.total ?? "—"} total</p>
                  <p className="text-xs text-muted-foreground">Stale ratio {percent(metrics.facts.staleRatio)}</p>
                </div>
                <div className="rounded-md border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Proposal acceptance</p>
                  <p className="text-lg font-semibold">{percent(metrics.extraction.acceptanceRate)}</p>
                  <p className="text-xs text-muted-foreground">{metrics.extraction.confirmed ?? "—"} confirmed / {metrics.extraction.proposed ?? "—"} proposed</p>
                </div>
                <div className="rounded-md border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Conflict rate</p>
                  <p className="text-lg font-semibold">{percent(metrics.conflicts.conflictRate)}</p>
                  <p className="text-xs text-muted-foreground">{metrics.conflicts.conflicts ?? "—"} / {metrics.conflicts.writes ?? "—"} write attempts</p>
                </div>
                <div className="rounded-md border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Retrieval hit rate</p>
                  <p className="text-lg font-semibold">{percent(metrics.retrieval.hitRate)}</p>
                  <p className="text-xs text-muted-foreground">{metrics.retrieval.events ?? "—"} retrievals · {metrics.retrieval.averageTokensPerEvent === null ? "token data unavailable" : `${Math.round(metrics.retrieval.averageTokensPerEvent)} avg tokens / ${metrics.retrieval.tokenCap} cap`}{metrics.retrieval.sampled ? " · sampled" : ""}</p>
                </div>
                <div className="rounded-md border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Shadow activation mode</p>
                  <p className="text-lg font-semibold">{metrics.shadow.decisions ?? "—"} decisions</p>
                  <p className="text-xs text-muted-foreground">Would activate {metrics.shadow.wouldActivate ?? "—"} · current active {metrics.shadow.currentActivated ?? "—"} · agreement {percent(metrics.shadow.agreementRate)}</p>
                </div>
                <div className="rounded-md border bg-background p-3">
                  <p className="text-xs text-muted-foreground">Golden evals</p>
                  <p className="text-lg font-semibold">{metrics.eval.ranAt ? percent(metrics.eval.passRate) : "Not run"}</p>
                  <p className="text-xs text-muted-foreground">{metrics.eval.ranAt ? `${metrics.eval.passed ?? 0}/${metrics.eval.total ?? 0} passed · ${metrics.eval.ranAt.slice(0, 10)}` : "Run bun run eval:memory"}</p>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      <form
        className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:grid-cols-4"
        onSubmit={(event) => { event.preventDefault(); applySearch(); }}
      >
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search key, scope, namespace…" aria-label="Search memory" />
        <select
          className="h-9 rounded-md border bg-background px-3 text-sm"
          value={scopeType}
          onChange={(event) => { setScopeType(event.target.value); setPage(1); }}
          aria-label="Scope type"
        >
          {SCOPE_TYPES.map((value) => <option key={value} value={value}>{value || "All scopes"}</option>)}
        </select>
        <select
          className="h-9 rounded-md border bg-background px-3 text-sm"
          value={status}
          onChange={(event) => { setStatus(event.target.value); setPage(1); }}
          aria-label="Memory status"
        >
          <option value="">All statuses</option>
          <option value="active">active</option>
          <option value="draft">draft</option>
          <option value="deleted">deleted</option>
          <option value="expired">expired</option>
          <option value="superseded">superseded</option>
        </select>
        <div className="flex gap-2">
          <Button type="submit" size="sm">Search</Button>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Support reason for detail access" aria-label="Support reason" />
        </div>
      </form>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {!loading && rows.length === 0 && <div className="rounded-md border p-6 text-center text-sm text-muted-foreground">No memory records match.</div>}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Scope</th><th className="p-3">Namespace</th><th className="p-3">Key</th><th className="p-3">Value</th><th className="p-3">Status</th><th className="p-3">Source</th><th className="p-3">Action</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="p-3">{row.scopeType}:{row.scopeId ?? "—"}</td>
                <td className="p-3">{row.namespace}</td>
                <td className="p-3">{row.key}</td>
                <td className="p-3 font-mono text-xs">{row.valueMasked}</td>
                <td className="p-3"><Badge variant={row.status === "active" ? "default" : "secondary"}>{row.status}</Badge></td>
                <td className="p-3">{row.sourceType}</td>
                <td className="p-3"><Button size="sm" onClick={() => void open(row)}>View</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Showing {from}–{to} of {total}</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={loading || page <= 1}>Previous</Button>
          <Button variant="outline" size="sm" onClick={() => setPage((value) => value + 1)} disabled={loading || page * PAGE_SIZE >= total}>Next</Button>
        </div>
      </div>

      {selected && (
        <div className="grid gap-3 rounded-lg border p-4">
          <p className="text-sm font-medium">Edit {selected.namespace}.{selected.key}</p>
          <textarea className="min-h-28 w-full rounded-md border bg-background p-2 font-mono text-xs" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex gap-2">
            <Button onClick={() => void save()}>Save</Button>
            <Button variant="outline" disabled={consolidating} onClick={() => void consolidate()}>
              {consolidating && <Loader2 className="h-4 w-4 animate-spin" />}
              Consolidate now
            </Button>
            <Button variant="destructive" onClick={() => void forget()}>Delete</Button>
            <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
          </div>
          {selected.revisions && selected.revisions.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Revision history</p>
              <ol className="space-y-2">
                {selected.revisions.map((revision) => (
                  <li key={revision.id} className="rounded-md border bg-muted/20 p-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">#{revision.revision} · {revision.action}</Badge>
                      <span className="text-muted-foreground">{revision.status}</span>
                      <span className="ml-auto text-muted-foreground">{formatDate(revision.createdAt)}</span>
                    </div>
                    <p className="mt-1 break-words text-muted-foreground">{revision.key} · {revision.valueMasked}</p>
                    <p className="mt-1 break-words text-muted-foreground">
                      {revision.actorType}{revision.actorId ? ` ${revision.actorId}` : ""}{revision.reason ? ` · ${revision.reason}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
