"use client";

/** Admin deletion queue: review PDPA requests and fulfil them with a recorded reason. */
import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDateTime } from "@/lib/core/format";

type DeletionRequestRow = {
  requestId: string;
  userId: string;
  accountEmail: string | null;
  accountName: string | null;
  accountStatus: string | null;
  status: "PENDING_ADMIN_REVIEW" | "FULFILLED";
  requestedAt: string;
  fulfilledAt: string | null;
  fulfilledBy: string | null;
  reason: string | null;
};

export function DeletionRequestsManager() {
  const [rows, setRows] = useState<DeletionRequestRow[]>([]);
  const [reason, setReason] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiJson<{ requests?: DeletionRequestRow[] }>("/api/admin/data/deletion-requests");
      setRows(data.requests ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load deletion requests"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function fulfil(row: DeletionRequestRow) {
    if (reason.trim().length < 4) {
      toast.error("Enter a fulfilment reason first");
      return;
    }
    if (confirmingId !== row.requestId) {
      setConfirmingId(row.requestId);
      return;
    }
    setBusyId(row.requestId);
    try {
      const result = await apiJson<{ ok: boolean; error?: string }>("/api/admin/data/deletion-requests", {
        method: "POST",
        body: JSON.stringify({ requestId: row.requestId, reason }),
      });
      if (!result.ok) throw new Error(result.error ?? "Could not fulfil deletion");
      toast.success("Deletion fulfilled and audited");
      setConfirmingId(null);
      setReason("");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not fulfil deletion"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Deletion Requests</h1>
          <p className="text-sm text-muted-foreground">PDPA deletion queue. Fulfilment purges member-owned data, anonymises shared records and deletes the account last.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Refresh
        </Button>
      </div>

      <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:grid-cols-2">
        <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Fulfilment reason (required, 4+ characters)" aria-label="Fulfilment reason" />
        <p className="self-center text-xs text-muted-foreground">The button asks for a second click before any data is removed.</p>
      </div>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[1050px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">Request</th>
              <th className="p-3">Account</th>
              <th className="p-3">Status</th>
              <th className="p-3">Requested</th>
              <th className="p-3">Fulfilled</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.requestId} className="border-t">
                <td className="p-3 font-mono text-xs">{row.requestId}</td>
                <td className="p-3">
                  <div className="font-medium">{row.accountEmail ?? "Account removed"}</div>
                  <div className="font-mono text-xs text-muted-foreground">{row.userId}</div>
                  {row.accountStatus && <div className="text-xs text-muted-foreground">{row.accountStatus}</div>}
                </td>
                <td className="p-3">
                  <Badge variant={row.status === "FULFILLED" ? "secondary" : "default"}>
                    {row.status === "FULFILLED" ? "Fulfilled" : "Pending review"}
                  </Badge>
                </td>
                <td className="p-3">{formatDateTime(row.requestedAt)}</td>
                <td className="p-3 text-xs">
                  {row.fulfilledAt ? (
                    <>
                      <div>{formatDateTime(row.fulfilledAt)}</div>
                      <div className="text-muted-foreground">{row.reason ?? "—"}</div>
                    </>
                  ) : "—"}
                </td>
                <td className="p-3">
                  {row.status === "PENDING_ADMIN_REVIEW" ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busyId === row.requestId || reason.trim().length < 4}
                      onClick={() => void fulfil(row)}
                    >
                      {busyId === row.requestId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      {confirmingId === row.requestId ? "Confirm fulfilment" : "Fulfil deletion"}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Complete</span>
                  )}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No deletion requests.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
