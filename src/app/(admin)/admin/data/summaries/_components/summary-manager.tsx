"use client";

/**
 * [INPUT]: depends on /api/admin/data/summaries list and reason-gated detail contracts plus shared UI primitives
 * [OUTPUT]: exports SummaryManager; renders summary metadata list and audited detail inspection
 * [POS]: admin chat-summary inspection screen; summary text appears only after a reason-gated detail response
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type Row = {
  id: string; chatSessionId: string; sessionTitle: string; assistant: string; userId: string | null;
  tokenEstimate: number; status: string; messageCount: number; createdAt: string;
};
type Detail = Row & { summary: string };

export function SummaryManager() {
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ summaries?: Row[] }>("/api/admin/data/summaries");
      setRows(data.summaries ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load chat summaries"));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function inspect() {
    if (!selected) return;
    try {
      const data = await apiJson<{ ok: boolean; summary?: Detail; error?: string }>("/api/admin/data/summaries", {
        method: "POST",
        body: JSON.stringify({ id: selected.id, reason }),
      });
      if (!data.ok || !data.summary) throw new Error(data.error ?? "Inspection failed");
      setDetail(data.summary);
      toast.success("Chat summary inspected and audited");
    } catch (e) {
      toast.error(errorMessage(e, "Inspection failed"));
    }
  }

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-xl font-semibold">Chat Summaries</h1>
        <p className="text-sm text-muted-foreground">Inspect rolling chat summaries with a recorded support reason. Summary text stays hidden until inspected.</p>
      </div>
      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Chat</th><th className="p-3">Assistant</th><th className="p-3">Status</th><th className="p-3">Messages</th><th className="p-3">Tokens</th><th className="p-3">Created</th><th className="p-3">Action</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t">
                <td className="p-3"><span className="font-medium">{row.sessionTitle}</span><br /><span className="font-mono text-[10px] text-muted-foreground">{row.chatSessionId}</span></td>
                <td className="p-3">{row.assistant}</td>
                <td className="p-3"><Badge variant={row.status === "active" ? "default" : "secondary"}>{row.status}</Badge></td>
                <td className="p-3">{row.messageCount}</td>
                <td className="p-3">{row.tokenEstimate}</td>
                <td className="p-3 text-xs text-muted-foreground">{row.createdAt.slice(0, 16).replace("T", " ")}</td>
                <td className="p-3"><Button size="xs" variant="outline" onClick={() => { setSelected(row); setDetail(null); setReason(""); }}>Inspect</Button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No chat summaries yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {selected && (
        <section aria-label="Chat summary inspection" className="grid gap-2 rounded-lg border p-4">
          <h2 className="text-sm font-semibold">Inspect: {selected.sessionTitle}</h2>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[240px] flex-1 text-xs text-muted-foreground">Support reason
              <Input aria-label="Inspection reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for viewing this summary" className="mt-1" />
            </label>
            <Button onClick={() => void inspect()} disabled={reason.trim().length < 4}>Inspect summary</Button>
            <Button variant="ghost" onClick={() => { setSelected(null); setDetail(null); }}>Close</Button>
          </div>
          {detail && (
            <div className="grid gap-1 rounded-md border bg-background/60 p-3">
              <p className="text-xs text-muted-foreground">Session {detail.chatSessionId} · {detail.assistant} · {detail.messageCount} messages · {detail.tokenEstimate} estimated tokens</p>
              <pre className="whitespace-pre-wrap break-words font-sans text-xs">{detail.summary}</pre>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
