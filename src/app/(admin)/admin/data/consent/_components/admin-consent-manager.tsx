"use client";

/** Admin consent audit table. */
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type ConsentRow = { id: string; userId: string; consentType: string; status: string; policyVersion: string; source: string; grantedAt: string | null; withdrawnAt: string | null };

export function AdminConsentManager() {
  const [rows, setRows] = useState<ConsentRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ consents?: ConsentRow[] }>("/api/admin/data/consent");
      setRows(data.consents ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load consent records"));
    }
  }, []);
  useEffect(() => {
    // Initial load is an external fetch, not a derived state update.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-xl font-semibold">Consent Audit</h1>
        <p className="text-sm text-muted-foreground">Read-only PDPA consent state. Changes are made by the account owner.</p>
      </div>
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
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No consent records available. Schema migration required.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
