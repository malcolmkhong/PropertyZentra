/**
 * [INPUT]: depends on GET/POST/PATCH /api/admin/data/datasets
 * [OUTPUT]: exports DatasetGovernanceDashboard for /admin/data/datasets
 * [POS]: admin-only governance screen for evaluation snapshots; shows aggregate exports only
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Download, Loader2, Trash2 } from "lucide-react";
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

type DatasetRow = {
  id: string;
  name: string;
  description: string | null;
  sourceCriteria: string;
  consentBasis: string;
  status: string;
  approvedBy: string | null;
  createdAt: string;
  exportedAt: string | null;
  expiresAt: string | null;
};

export function DatasetGovernanceDashboard() {
  const [rows, setRows] = useState<DatasetRow[]>([]);
  const [name, setName] = useState("");
  const [sourceCriteria, setSourceCriteria] = useState("");
  const [consentBasis, setConsentBasis] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const payload = await apiJson<{ datasets: DatasetRow[] }>("/api/admin/data/datasets");
      setRows(payload.datasets ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load datasets"));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function mutate(payload: Record<string, unknown>) {
    setLoading(true);
    try {
      await apiJson("/api/admin/data/datasets", { method: "PATCH", body: JSON.stringify(payload) });
      toast.success("Dataset updated");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not update dataset"));
    } finally {
      setLoading(false);
    }
  }

  async function create() {
    setLoading(true);
    try {
      await apiJson("/api/admin/data/datasets", {
        method: "POST",
        body: JSON.stringify({ name, sourceCriteria, consentBasis, expiresAt: expiresAt || undefined }),
      });
      setName("");
      setSourceCriteria("");
      setConsentBasis("");
      setExpiresAt("");
      toast.success("Dataset draft created");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not create dataset"));
    } finally {
      setLoading(false);
    }
  }

  async function exportDataset(id: string) {
    setLoading(true);
    try {
      const payload = await apiJson<{ export: { cohorts: unknown[]; suppressedCohorts: number } }>("/api/admin/data/datasets", {
        method: "PATCH",
        body: JSON.stringify({ id, action: "export" }),
      });
      const blob = new Blob([JSON.stringify(payload.export, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `dataset-${id}.json`;
      link.click();
      URL.revokeObjectURL(url);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not export dataset"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-xl font-semibold">Dataset Governance</h1>
        <p className="text-sm text-muted-foreground">Evaluation snapshots use aggregate cohorts only. Exports include only accounts with active MODEL_TRAINING consent, and cohorts below 20 are suppressed.</p>
      </div>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}

      <Card>
        <CardHeader>
          <CardTitle>Create draft snapshot</CardTitle>
          <CardDescription>Record the source criteria, legal basis and expiry before approval.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Dataset name" />
          <Input value={sourceCriteria} onChange={(e) => setSourceCriteria(e.target.value)} placeholder="Source criteria" />
          <Input value={consentBasis} onChange={(e) => setConsentBasis(e.target.value)} placeholder="Consent / legal basis" />
          <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          <Button className="sm:col-span-2" onClick={() => void create()} disabled={loading}>Create draft</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Snapshots</CardTitle>
          <CardDescription>{rows.length} snapshot(s)</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead><TableHead>Status</TableHead><TableHead>Basis</TableHead>
                  <TableHead>Expires</TableHead><TableHead>Exported</TableHead><TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-4 text-center text-muted-foreground">No dataset snapshots.</TableCell></TableRow>
                ) : rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{row.name}</TableCell>
                    <TableCell>{row.status}</TableCell>
                    <TableCell className="max-w-[220px] truncate">{row.consentBasis}</TableCell>
                    <TableCell>{row.expiresAt ? formatDateTime(row.expiresAt) : "—"}</TableCell>
                    <TableCell>{row.exportedAt ? formatDateTime(row.exportedAt) : "—"}</TableCell>
                    <TableCell className="flex gap-2">
                      <Button size="sm" variant="outline" disabled={loading || row.status === "APPROVED"} onClick={() => void mutate({ id: row.id, action: "approve" })}>
                        <Check className="h-4 w-4" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" disabled={loading || row.status !== "APPROVED"} onClick={() => void exportDataset(row.id)}>
                        <Download className="h-4 w-4" /> Export
                      </Button>
                      <Button size="sm" variant="outline" disabled={loading} onClick={() => void mutate({ id: row.id, action: "delete" })}>
                        <Trash2 className="h-4 w-4" /> Delete
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
