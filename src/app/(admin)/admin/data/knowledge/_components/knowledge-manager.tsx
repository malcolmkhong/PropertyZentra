"use client";

/** Knowledge admin: list, import draft and publish approved documents. */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type Doc = { id: string; title: string; scope: string; status: string; version: number; language: string; updatedAt: string };

export function KnowledgeManager() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [scope, setScope] = useState("MEMBER");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ documents?: Doc[] }>("/api/admin/data/knowledge");
      setDocs(data.documents ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load knowledge documents"));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function create() {
    try {
      const result = await apiJson<{ ok: boolean; error?: string }>("/api/admin/data/knowledge", {
        method: "POST",
        body: JSON.stringify({ title, text, scope, sourceType: "manual", language: "en" }),
      });
      if (!result.ok) throw new Error(result.error ?? "Import failed");
      toast.success("Knowledge draft imported");
      setTitle(""); setText("");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Import failed"));
    }
  }

  async function publish(documentId: string) {
    try {
      const result = await apiJson<{ ok: boolean; error?: string }>("/api/admin/data/knowledge", {
        method: "PATCH",
        body: JSON.stringify({ documentId }),
      });
      if (!result.ok) throw new Error(result.error ?? "Publish failed");
      toast.success("Knowledge document published");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Publish failed"));
    }
  }

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-xl font-semibold">Knowledge Base</h1>
        <p className="text-sm text-muted-foreground">Import drafts and publish approved role-isolated guidance.</p>
      </div>
      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}

      <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:grid-cols-[1fr_180px]">
        <div className="grid gap-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Document title" />
          <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Approved guidance text" rows={5} />
        </div>
        <div className="grid gap-2">
          <Input value={scope} onChange={(e) => setScope(e.target.value)} placeholder="MEMBER | AGENT | ADMIN | ORG" />
          <Button onClick={() => void create()} disabled={!title.trim() || !text.trim()}>Import draft</Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Title</th><th className="p-3">Scope</th><th className="p-3">Status</th><th className="p-3">Version</th><th className="p-3">Action</th></tr>
          </thead>
          <tbody>
            {docs.map((doc) => (
              <tr key={doc.id} className="border-t">
                <td className="p-3">{doc.title}</td>
                <td className="p-3">{doc.scope}</td>
                <td className="p-3"><Badge variant={doc.status === "APPROVED" ? "default" : "secondary"}>{doc.status}</Badge></td>
                <td className="p-3">v{doc.version}</td>
                <td className="p-3">{doc.status !== "APPROVED" && <Button size="sm" onClick={() => void publish(doc.id)}>Publish</Button>}</td>
              </tr>
            ))}
            {docs.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No knowledge documents yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
