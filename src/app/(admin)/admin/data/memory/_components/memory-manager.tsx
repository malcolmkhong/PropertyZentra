"use client";

/** Admin memory governance: masked list, reason-gated detail, edit and delete. */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiJson, errorMessage } from "@/lib/core/api-client";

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

type MemoryDetail = MemoryRow & { value: string };

export function MemoryManager() {
  const [rows, setRows] = useState<MemoryRow[]>([]);
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState("");
  const [selected, setSelected] = useState<MemoryDetail | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ memories?: MemoryRow[] }>("/api/admin/data/memory");
      setRows(data.memories ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load memory records"));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = rows.filter((row) => `${row.scopeType} ${row.namespace} ${row.key}`.toLowerCase().includes(query.toLowerCase()));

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

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-xl font-semibold">Memory Governance</h1>
        <p className="text-sm text-muted-foreground">Private, scoped memory records. Detail access requires a reason and writes an audit event.</p>
      </div>

      <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:grid-cols-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by scope, namespace or key…" />
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Support reason for detail access" />
      </div>

      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {rows.length === 0 && <div className="rounded-md border p-6 text-center text-sm text-muted-foreground">No memory records available. Schema migration required.</div>}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Scope</th><th className="p-3">Namespace</th><th className="p-3">Key</th><th className="p-3">Value</th><th className="p-3">Status</th><th className="p-3">Source</th><th className="p-3">Action</th></tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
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

      {selected && (
        <div className="grid gap-3 rounded-lg border p-4">
          <p className="text-sm font-medium">Edit {selected.namespace}.{selected.key}</p>
          <textarea className="min-h-28 w-full rounded-md border bg-background p-2 font-mono text-xs" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex gap-2">
            <Button onClick={() => void save()}>Save</Button>
            <Button variant="destructive" onClick={() => void forget()}>Delete</Button>
            <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
          </div>
        </div>
      )}
    </div>
  );
}
