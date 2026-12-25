"use client";

/**
 * [INPUT]: depends on /api/admin/data/knowledge list/detail/import/edit/publish/archive/stale/rollback/search-test contracts and shared UI primitives
 * [OUTPUT]: exports KnowledgeManager; admin knowledge list, draft import/edit, publish/archive/stale/rollback, version history and role-filtered search test
 * [POS]: admin knowledge-base screen; all writes stay server-validated and every mutation returns through load/detail refresh
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type Doc = {
  id: string; title: string; scope: string; status: string; version: number; language: string;
  accessLevel: string; sourcePath: string | null; sourceUrl: string | null; reviewAt: string | null;
  date: string | null; updatedAt: string; chunkCount: number; reviewDue: boolean;
};

type Detail = {
  ok: boolean;
  document: Doc;
  chunks: Array<{ ordinal: number; text: string; tokenCount: number }>;
  versions: Array<{ version: number; action: string; createdAt: string; actorId: string; reason: string | null }>;
};

type SearchResult = {
  id: string; documentId: string; title: string; text: string; version: number;
  scope?: string | null; date?: string | null; sourcePath?: string | null; sourceUrl?: string | null;
};

const SCOPES = ["MEMBER", "INVESTOR", "AGENT", "ADMIN", "ORG"];
const ACCESS_LEVELS = ["public", "role", "org", "admin", "private"];
const DAY = (value: string | null | undefined) => (value ? value.slice(0, 10) : "");

export function KnowledgeManager() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [scope, setScope] = useState("MEMBER");
  const [language, setLanguage] = useState("en");
  const [accessLevel, setAccessLevel] = useState("role");
  const [reviewAt, setReviewAt] = useState("");
  const [sourcePath, setSourcePath] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("MEMBER");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searchUnavailable, setSearchUnavailable] = useState(false);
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

  const loadDetail = useCallback(async (id: string) => {
    try {
      const data = await apiJson<Detail>(`/api/admin/data/knowledge?id=${encodeURIComponent(id)}`);
      if (data.ok) setDetail(data);
    } catch (e) {
      toast.error(errorMessage(e, "Could not load document detail"));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function resetForm() {
    setEditingId(null);
    setTitle(""); setText(""); setScope("MEMBER"); setLanguage("en");
    setAccessLevel("role"); setReviewAt(""); setSourcePath("");
  }

  async function save() {
    const payload = {
      action: editingId ? "edit" : "import",
      ...(editingId ? { documentId: editingId } : {}),
      title, text, scope, language, accessLevel,
      sourcePath: sourcePath.trim() || null,
      reviewAt: reviewAt || null,
      sourceType: "manual",
    };
    try {
      const result = await apiJson<{ ok: boolean; error?: string; documentId?: string }>("/api/admin/data/knowledge", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!result.ok) throw new Error(result.error ?? "Save failed");
      toast.success(editingId ? "Knowledge document saved as draft" : "Knowledge draft imported");
      const savedId = editingId ?? result.documentId;
      resetForm();
      await load();
      if (savedId) await loadDetail(savedId);
    } catch (e) {
      toast.error(errorMessage(e, "Save failed"));
    }
  }

  async function action(body: Record<string, unknown>, message: string) {
    try {
      const result = await apiJson<{ ok: boolean; error?: string; marked?: number }>("/api/admin/data/knowledge", {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      if (!result.ok) throw new Error(result.error ?? "Action failed");
      toast.success(body.action === "mark_overdue" ? `${result.marked ?? 0} overdue document(s) marked stale` : message);
      await load();
      if (typeof body.documentId === "string") await loadDetail(body.documentId);
    } catch (e) {
      toast.error(errorMessage(e, "Action failed"));
    }
  }

  async function editDocument(doc: Doc) {
    try {
      const data = await apiJson<Detail>(`/api/admin/data/knowledge?id=${encodeURIComponent(doc.id)}`);
      if (!data.ok) throw new Error("Document not found");
      setEditingId(data.document.id);
      setTitle(data.document.title);
      setText((data.chunks ?? []).map((chunk) => chunk.text).join("\n\n"));
      setScope(data.document.scope);
      setLanguage(data.document.language);
      setAccessLevel(data.document.accessLevel);
      setReviewAt(DAY(data.document.reviewAt));
      setSourcePath(data.document.sourcePath ?? "");
      setDetail(data);
    } catch (e) {
      toast.error(errorMessage(e, "Could not load document for editing"));
    }
  }

  async function importSeeds() {
    try {
      const result = await apiJson<{ ok: boolean; imported?: number; skipped?: number; error?: string }>("/api/admin/data/knowledge", {
        method: "POST",
        body: JSON.stringify({ action: "import_seed" }),
      });
      if (!result.ok) throw new Error(result.error ?? "Seed import failed");
      toast.success(`Imported ${result.imported ?? 0} built-in draft(s), skipped ${result.skipped ?? 0}`);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Seed import failed"));
    }
  }

  async function runSearch() {
    setResults(null);
    setSearchUnavailable(false);
    try {
      const data = await apiJson<{ ok: boolean; results?: SearchResult[]; unavailable?: boolean; error?: string }>("/api/admin/data/knowledge", {
        method: "POST",
        body: JSON.stringify({ action: "search", query, role }),
      });
      if (data.error) throw new Error(data.error);
      setResults(data.results ?? []);
      setSearchUnavailable(data.unavailable === true);
    } catch (e) {
      toast.error(errorMessage(e, "Search test failed"));
    }
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Knowledge Base</h1>
          <p className="text-sm text-muted-foreground">Import drafts, review stale guidance, publish, archive and roll back audited versions.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void importSeeds()}>Import built-in drafts</Button>
          <Button variant="outline" onClick={() => void action({ action: "mark_overdue" }, "Overdue documents marked stale")}>Mark overdue stale</Button>
        </div>
      </div>
      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}

      <div className="grid gap-3 rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">{editingId ? "Edit document (saved as draft)" : "Import draft"}</h2>
          {editingId && <Button size="sm" variant="ghost" onClick={resetForm}>Cancel edit</Button>}
        </div>
        <Input aria-label="Document title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Document title" />
        <Textarea aria-label="Approved guidance text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Approved guidance text" rows={5} />
        <div className="grid gap-2 md:grid-cols-5">
          <label className="text-xs text-muted-foreground">Scope
            <select aria-label="Scope" value={scope} onChange={(e) => setScope(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm">
              {SCOPES.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted-foreground">Access level
            <select aria-label="Access level" value={accessLevel} onChange={(e) => setAccessLevel(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm">
              {ACCESS_LEVELS.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted-foreground">Language
            <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm">
              <option value="en">en</option><option value="ms">ms</option><option value="zh">zh</option>
            </select>
          </label>
          <label className="text-xs text-muted-foreground">Review date
            <Input aria-label="Review date" type="date" value={reviewAt} onChange={(e) => setReviewAt(e.target.value)} className="mt-1" />
          </label>
          <label className="text-xs text-muted-foreground">Source path
            <Input aria-label="Source path" value={sourcePath} onChange={(e) => setSourcePath(e.target.value)} className="mt-1" placeholder="e.g. docs/help.md" />
          </label>
        </div>
        <div>
          <Button onClick={() => void save()} disabled={!title.trim() || !text.trim()}>{editingId ? "Save edit" : "Import draft"}</Button>
        </div>
      </div>

      <div className="grid gap-2 rounded-lg border p-4">
        <h2 className="text-sm font-semibold">Search test (role-filtered approved guidance)</h2>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[220px] flex-1 text-xs text-muted-foreground">Query
            <Input aria-label="Search test query" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. saved search privacy" className="mt-1" />
          </label>
          <label className="text-xs text-muted-foreground">Preview role
            <select aria-label="Preview role" value={role} onChange={(e) => setRole(e.target.value)} className="mt-1 block rounded-md border bg-background px-2 py-1.5 text-sm">
              {["MEMBER", "INVESTOR", "AGENT", "ADMIN"].map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <Button variant="outline" onClick={() => void runSearch()} disabled={query.trim().length < 2}>Run search</Button>
        </div>
        {searchUnavailable && <p className="text-xs text-amber-700 dark:text-amber-300">Knowledge base temporarily unavailable.</p>}
        {results && results.length === 0 && !searchUnavailable && <p className="text-xs text-muted-foreground">No approved guidance matched for this role.</p>}
        {results && results.length > 0 && (
          <ul aria-label="Search test results" className="space-y-1">
            {results.map((result) => (
              <li key={result.id} className="rounded-md border bg-background/60 px-2.5 py-1.5 text-xs">
                <span className="font-medium">{result.title} v{result.version}</span>
                {result.date && <span className="ml-1.5 text-muted-foreground">{DAY(result.date)}</span>}
                {result.scope && <Badge variant="outline" className="ml-1.5 h-4 px-1.5 text-[10px]">{result.scope}</Badge>}
                <p className="mt-0.5 line-clamp-2 text-muted-foreground">{result.text}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Title</th><th className="p-3">Scope</th><th className="p-3">Status</th><th className="p-3">Version</th><th className="p-3">Source / date</th><th className="p-3">Review</th><th className="p-3">Chunks</th><th className="p-3">Actions</th></tr>
          </thead>
          <tbody>
            {docs.map((doc) => (
              <tr key={doc.id} className="border-t align-top">
                <td className="p-3 font-medium">{doc.title}</td>
                <td className="p-3">{doc.scope}</td>
                <td className="p-3"><Badge variant={doc.status === "APPROVED" ? "default" : "secondary"}>{doc.status}</Badge></td>
                <td className="p-3">v{doc.version}</td>
                <td className="p-3 text-xs text-muted-foreground">{doc.sourcePath ?? "—"}<br />{DAY(doc.date)}</td>
                <td className="p-3 text-xs">{DAY(doc.reviewAt) || "—"}{doc.reviewDue && <Badge variant="destructive" className="ml-1">Review due</Badge>}</td>
                <td className="p-3">{doc.chunkCount}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-1">
                    <Button size="xs" variant="ghost" onClick={() => void editDocument(doc)}>Edit</Button>
                    {doc.status !== "APPROVED" && doc.status !== "ARCHIVED" && <Button size="xs" onClick={() => void action({ action: "publish", documentId: doc.id }, "Document published")}>Publish</Button>}
                    {doc.status === "APPROVED" && <Button size="xs" variant="outline" onClick={() => void action({ action: "stale", documentId: doc.id }, "Document marked stale")}>Mark stale</Button>}
                    {doc.status !== "ARCHIVED" && <Button size="xs" variant="outline" onClick={() => void action({ action: "archive", documentId: doc.id }, "Document archived")}>Archive</Button>}
                    <Button size="xs" variant="ghost" onClick={() => void loadDetail(doc.id)}>History</Button>
                  </div>
                </td>
              </tr>
            ))}
            {docs.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No knowledge documents yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {detail && (
        <section aria-label="Knowledge document history" className="grid gap-2 rounded-lg border p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{detail.document.title} — versions</h2>
            <Button size="xs" variant="ghost" onClick={() => setDetail(null)}>Close</Button>
          </div>
          <p className="text-xs text-muted-foreground">Current v{detail.document.version} · {detail.document.status} · {detail.document.chunkCount} chunk(s)</p>
          <ul className="space-y-1">
            {detail.versions.map((version) => (
              <li key={`${version.version}-${version.createdAt}`} className="flex flex-wrap items-center gap-2 rounded-md border bg-background/60 px-2.5 py-1.5 text-xs">
                <span className="font-medium">v{version.version}</span>
                <Badge variant="outline" className="h-4 px-1.5 text-[10px]">{version.action}</Badge>
                <span className="text-muted-foreground">{version.createdAt.slice(0, 10)}</span>
                {version.reason && <span className="text-muted-foreground">{version.reason}</span>}
                <Button size="xs" variant="outline" className="ml-auto" disabled={version.version === detail.document.version && detail.document.status === "APPROVED"} onClick={() => void action({ action: "rollback", documentId: detail.document.id, version: version.version }, `Rolled back to v${version.version}`)}>Rollback v{version.version}</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
