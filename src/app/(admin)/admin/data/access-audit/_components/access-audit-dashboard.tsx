/**
 * [INPUT]: depends on GET /api/admin/data/access-audit and its row contract
 * [OUTPUT]: exports the AccessAuditDashboard component for /admin/data/access-audit
 * [POS]: admin-only audit reader; displays actor, target, reason and time without exposing secrets
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Download, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDateTime } from "@/lib/core/format";

type AuditRow = {
  id: string;
  source: "MEMORY" | "KB" | "SYSTEM";
  action: string;
  actorId: string | null;
  scopeType: string | null;
  scopeId: string | null;
  namespace: string | null;
  key: string | null;
  reason: string | null;
  detail: string | null;
  createdAt: string;
};

type AuditPayload = {
  rows: AuditRow[];
  warnings: string[];
};

export function AccessAuditDashboard() {
  const [actorId, setActorId] = useState("");
  const [action, setAction] = useState("");
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (actorId.trim()) params.set("actorId", actorId.trim());
      if (action.trim()) params.set("action", action.trim());
      const payload = await apiJson<AuditPayload>(`/api/admin/data/access-audit?${params.toString()}`);
      setRows(payload.rows ?? []);
      setWarnings(payload.warnings ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load access audit"));
    } finally {
      setLoading(false);
    }
  }, [actorId, action]);

  useEffect(() => { void load(); }, [load]);

  function exportCsv() {
    const header = ["createdAt", "source", "action", "actorId", "scopeType", "scopeId", "namespace", "key", "reason", "detail"];
    const quote = (value: string | null) => `"${(value ?? "").replaceAll('"', '""')}"`;
    const lines = [header.join(",")];
    for (const row of rows) {
      lines.push([
        row.createdAt, row.source, row.action, row.actorId, row.scopeType,
        row.scopeId, row.namespace, row.key, row.reason, row.detail,
      ].map(quote).join(","));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "propertyzentra-access-audit.csv";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Audit export downloaded");
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Access Audit</h1>
          <p className="text-sm text-muted-foreground">
            Reason-based memory access, knowledge changes and system audit events. Values are shown without secrets.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Filter by actor id or action text. Leave both empty for recent events.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Input value={actorId} onChange={(event) => setActorId(event.target.value)} placeholder="Actor id" aria-label="Actor id" />
          <Input value={action} onChange={(event) => setAction(event.target.value)} placeholder="Action contains" aria-label="Action" />
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>
      )}

      {warnings.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" />Some audit sources are unavailable</p>
          <ul className="mt-1 list-disc pl-5">
            {warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" />Recent audit events</CardTitle>
          <CardDescription>{rows.length} event(s)</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Reason / detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-4 text-center text-muted-foreground">No audit events found.</TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap">{formatDateTime(row.createdAt)}</TableCell>
                      <TableCell>{row.source}</TableCell>
                      <TableCell className="font-medium">{row.action}</TableCell>
                      <TableCell className="max-w-[180px] truncate">{row.actorId ?? "—"}</TableCell>
                      <TableCell className="max-w-[220px] truncate">
                        {[row.scopeType, row.scopeId, row.namespace, row.key].filter(Boolean).join(" / ") || "—"}
                      </TableCell>
                      <TableCell className="max-w-[320px] truncate">{row.reason || row.detail || "—"}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
