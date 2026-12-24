/**
 * [INPUT]: depends on /api/admin/data/consent, shared consent type vocabulary and UI primitives
 * [OUTPUT]: exports AdminConsentManager with consent-type filters covering all consent types and read-only table
 * [POS]: admin consent audit view; reads and exports consent rows without mutating consent state
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

/** Read-only admin consent audit: search, filter, paginate and export. */
import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { CONSENT_TYPES as ALL_CONSENT_TYPES } from "@/features/consent/constants";

type ConsentRow = { id: string; userId: string; consentType: string; status: string; policyVersion: string; source: string; grantedAt: string | null; withdrawnAt: string | null };
type ConsentPayload = { consents?: ConsentRow[]; total?: number };

const PAGE_SIZE = 50;
const CONSENT_TYPES = ["", ...ALL_CONSENT_TYPES];

export function AdminConsentManager() {
  const [rows, setRows] = useState<ConsentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [consentType, setConsentType] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const queryParams = useCallback(() => {
    const params = new URLSearchParams();
    if (appliedSearch.trim()) params.set("search", appliedSearch.trim());
    if (consentType) params.set("consentType", consentType);
    if (status) params.set("status", status);
    return params;
  }, [appliedSearch, consentType, status]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = queryParams();
      params.set("page", String(page));
      params.set("pageSize", String(PAGE_SIZE));
      const data = await apiJson<ConsentPayload>(`/api/admin/data/consent?${params.toString()}`);
      setRows(data.consents ?? []);
      setTotal(data.total ?? 0);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load consent records"));
    } finally {
      setLoading(false);
    }
  }, [page, queryParams]);

  useEffect(() => {
    void load();
  }, [load]);

  async function exportCsv() {
    setExporting(true);
    try {
      const params = queryParams();
      params.set("format", "csv");
      const response = await fetch(`/api/admin/data/consent?${params.toString()}`);
      if (!response.ok) throw new Error(`Export failed (${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "propertyzentra-consent-audit.csv";
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Consent export downloaded");
    } catch (e) {
      toast.error(errorMessage(e, "Could not export consent records"));
    } finally {
      setExporting(false);
    }
  }

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Consent Audit</h1>
          <p className="text-sm text-muted-foreground">Read-only PDPA consent state. Changes are made by the account owner.</p>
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

      <form
        className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:grid-cols-4"
        onSubmit={(event) => { event.preventDefault(); setAppliedSearch(search); setPage(1); }}
      >
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search user id, type or policy…" aria-label="Search consents" />
        <select className="h-9 rounded-md border bg-background px-3 text-sm" value={consentType} onChange={(e) => { setConsentType(e.target.value); setPage(1); }} aria-label="Consent type">
          {CONSENT_TYPES.map((value) => <option key={value} value={value}>{value || "All consent types"}</option>)}
        </select>
        <select className="h-9 rounded-md border bg-background px-3 text-sm" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Consent status">
          <option value="">All statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="WITHDRAWN">WITHDRAWN</option>
          <option value="EXPIRED">EXPIRED</option>
        </select>
        <Button type="submit" size="sm">Search</Button>
      </form>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">User</th><th className="p-3">Type</th><th className="p-3">Status</th><th className="p-3">Policy</th><th className="p-3">Source</th><th className="p-3">Granted</th><th className="p-3">Withdrawn</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="p-3 font-mono text-xs">{row.userId}</td>
                <td className="p-3">{row.consentType}</td>
                <td className="p-3"><Badge variant={row.status === "ACTIVE" ? "default" : "secondary"}>{row.status}</Badge></td>
                <td className="p-3">{row.policyVersion}</td>
                <td className="p-3">{row.source}</td>
                <td className="p-3">{row.grantedAt ? new Date(row.grantedAt).toLocaleString() : "—"}</td>
                <td className="p-3">{row.withdrawnAt ? new Date(row.withdrawnAt).toLocaleString() : "—"}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No consent records match.</td></tr>}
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
    </div>
  );
}
