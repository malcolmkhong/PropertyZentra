"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ExternalLink, Loader2, MoreHorizontal, Newspaper, Pencil, Plus, Sparkles, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, timeAgo, labelize, parseList } from "@/lib/format";

export type NewsRow = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content: string | null;
  publisher: string;
  sourceUrl: string;
  cover: string | null;
  category: string;
  aiSummary: boolean;
  relatedAreas: string | null;
  relatedCategories: string | null;
  status: string;
  publishedAt: string;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const STATUSES = ["PENDING", "PUBLISHED", "ARCHIVED"];
const CATEGORIES = ["MARKET", "POLICY", "FINANCING", "INFRASTRUCTURE", "INDUSTRY", "LEGAL"];
const PAGE_SIZE = 20;

const STATUS_BADGE: Record<string, string> = {
  PENDING: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  PUBLISHED: "border-transparent bg-emerald-700 text-white",
  ARCHIVED: "border-transparent bg-muted text-muted-foreground",
};

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

type FormState = {
  title: string; slug: string; publisher: string; sourceUrl: string; category: string;
  summary: string; content: string; cover: string; aiSummary: boolean;
  relatedAreas: string; status: string;
};

const EMPTY_FORM: FormState = {
  title: "", slug: "", publisher: "", sourceUrl: "https://", category: "MARKET",
  summary: "", content: "", cover: "", aiSummary: false, relatedAreas: "", status: "PUBLISHED",
};

function formFromRow(row: NewsRow): FormState {
  return {
    title: row.title, slug: row.slug, publisher: row.publisher, sourceUrl: row.sourceUrl,
    category: row.category, summary: row.summary, content: row.content ?? "", cover: row.cover ?? "",
    aiSummary: row.aiSummary, relatedAreas: parseList<string>(row.relatedAreas).join(", "), status: row.status,
  };
}

export function NewsManager({ initialItems, initialTotal }: { initialItems: NewsRow[]; initialTotal: number }) {
  const [items, setItems] = useState<NewsRow[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [category, setCategory] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [editing, setEditing] = useState<"new" | NewsRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteRow, setDeleteRow] = useState<NewsRow | null>(null);

  const mounted = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) qs.set("q", q);
      if (status !== "ALL") qs.set("status", status);
      if (category !== "ALL") qs.set("category", category);
      const data = await apiJson<{ items: NewsRow[]; total: number }>(`/api/admin/news?${qs.toString()}`);
      setItems(data.items);
      setTotal(data.total);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load news");
    } finally {
      setLoading(false);
    }
  }, [q, status, category, page]);

  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    load();
  }, [load]);

  useEffect(() => {
    const t = setTimeout(() => { setQ(qInput); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function openNew() {
    setForm({ ...EMPTY_FORM });
    setSlugTouched(false);
    setEditing("new");
  }

  function openEdit(row: NewsRow) {
    setForm(formFromRow(row));
    setSlugTouched(true);
    setEditing(row);
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === "title" && !slugTouched) next.slug = slugify(String(value));
      return next;
    });
  }

  async function save() {
    if (!form.title.trim()) { toast.error("Title is required"); return; }
    if (!form.publisher.trim()) { toast.error("Publisher is required"); return; }
    if (!form.sourceUrl.trim().startsWith("https://")) { toast.error("Source URL must start with https://"); return; }
    if (!form.summary.trim()) { toast.error("Summary is required"); return; }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        slug: form.slug.trim() || undefined,
        publisher: form.publisher.trim(),
        sourceUrl: form.sourceUrl.trim(),
        category: form.category,
        summary: form.summary.trim(),
        content: form.content.trim() || null,
        cover: form.cover.trim() || null,
        aiSummary: form.aiSummary,
        relatedAreas: form.relatedAreas.split(",").map((s) => s.trim()).filter(Boolean),
        status: form.status,
      };
      if (editing === "new") {
        await apiJson("/api/admin/news", { method: "POST", body: JSON.stringify(payload) });
        toast.success("News entry created");
      } else if (editing) {
        await apiJson(`/api/admin/news/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("News entry saved");
      }
      setEditing(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function patch(row: NewsRow, body: Record<string, unknown>, successMsg: string) {
    try {
      await apiJson(`/api/admin/news/${row.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast.success(successMsg);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  }

  async function remove(row: NewsRow) {
    try {
      await apiJson(`/api/admin/news/${row.id}`, { method: "DELETE" });
      toast.success(`Deleted "${row.title}"`);
      setDeleteRow(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  }

  const editingRow = editing && editing !== "new" ? editing : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Input
          value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          placeholder="Search title or publisher"
          className="h-9 w-full md:w-64"
          aria-label="Search news"
        />
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="h-9 w-full md:w-40" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={(v) => { setCategory(v); setPage(1); }}>
          <SelectTrigger className="h-9 w-full md:w-48" aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All categories</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{labelize(c)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2 md:ml-auto">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {total} article{total === 1 ? "" : "s"}
            {loading && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin" />}
          </span>
          <Button onClick={openNew} className="h-9">
            <Plus className="h-4 w-4" /> New entry
          </Button>
        </div>
      </div>

      {/* Table */}
      {items.length === 0 ? (
        <EmptyState
          icon={Newspaper}
          title="No news entries found"
          description="Adjust the filters or add a new attributed news entry."
          action={<Button onClick={openNew}><Plus className="h-4 w-4" /> New entry</Button>}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="min-w-[880px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[30%]">Title</TableHead>
                <TableHead>Publisher</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>AI summary</TableHead>
                <TableHead>Published</TableHead>
                <TableHead>Verified</TableHead>
                <TableHead className="w-[110px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <p className="max-w-[280px] truncate text-sm font-medium" title={row.title}>{row.title}</p>
                    <a
                      href={row.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex max-w-[280px] items-center gap-1 text-xs text-bronze-dark hover:underline"
                    >
                      <span className="truncate">source</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{row.publisher}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{labelize(row.category)}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={STATUS_BADGE[row.status]}>{labelize(row.status)}</Badge>
                  </TableCell>
                  <TableCell>
                    {row.aiSummary ? (
                      <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">
                        <Sparkles className="h-3 w-3" /> AI
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">Manual</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(row.publishedAt)}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.verifiedAt ? timeAgo(row.verifiedAt) : "—"}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="outline" size="sm" className="h-8" onClick={() => openEdit(row)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="icon" className="h-8 w-8" aria-label={`Actions for ${row.title}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuLabel>Publication</DropdownMenuLabel>
                          {row.status !== "PUBLISHED" && (
                            <DropdownMenuItem onClick={() => patch(row, { status: "PUBLISHED" }, "Published")}>Publish</DropdownMenuItem>
                          )}
                          {row.status !== "PENDING" && (
                            <DropdownMenuItem onClick={() => patch(row, { status: "PENDING" }, "Moved to pending")}>Move to pending</DropdownMenuItem>
                          )}
                          {row.status !== "ARCHIVED" && (
                            <DropdownMenuItem onClick={() => patch(row, { status: "ARCHIVED" }, "Archived")}>Archive</DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onClick={() => setDeleteRow(row)}>
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Page {page} of {totalPages}</p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Prev</Button>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</Button>
        </div>
      </div>

      {/* Editor dialog */}
      <Dialog open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle className="font-serif">{editingRow ? `Edit entry: ${editingRow.title}` : "New news entry"}</DialogTitle>
            <DialogDescription>
              Entries must attribute the original publisher. The source link must be a secure https URL.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="na-title">Title *</Label>
              <Input id="na-title" value={form.title} onChange={(e) => setField("title", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="na-slug">Slug</Label>
              <Input
                id="na-slug"
                value={form.slug}
                onChange={(e) => { setSlugTouched(true); setField("slug", e.target.value); }}
                className="font-mono text-xs"
                placeholder="auto-generated-from-title"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="na-publisher">Publisher *</Label>
              <Input id="na-publisher" value={form.publisher} onChange={(e) => setField("publisher", e.target.value)} placeholder="e.g. The Edge Malaysia" />
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="na-url">Source URL *</Label>
              <Input id="na-url" type="url" inputMode="url" value={form.sourceUrl} onChange={(e) => setField("sourceUrl", e.target.value)} placeholder="https://publisher.com/article" className="font-mono text-xs" />
              <p className="text-xs text-muted-foreground">Must start with https:// — attributed link to the original report.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="na-category">Category</Label>
              <Select value={form.category} onValueChange={(v) => setField("category", v)}>
                <SelectTrigger id="na-category" aria-label="Category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{labelize(c)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="na-status">Status</Label>
              <Select value={form.status} onValueChange={(v) => setField("status", v)}>
                <SelectTrigger id="na-status" aria-label="Status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="na-summary">Summary *</Label>
              <Textarea id="na-summary" rows={3} value={form.summary} onChange={(e) => setField("summary", e.target.value)} placeholder="Attributed summary of the report" />
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="na-content">Content (optional)</Label>
              <Textarea id="na-content" rows={5} className="font-mono text-xs" value={form.content} onChange={(e) => setField("content", e.target.value)} placeholder="Extended notes, quotes or analysis. Markdown supported." />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="na-cover">Cover image URL</Label>
              <Input id="na-cover" value={form.cover} onChange={(e) => setField("cover", e.target.value)} placeholder="https://..." />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="na-related">Related areas</Label>
              <Input id="na-related" value={form.relatedAreas} onChange={(e) => setField("relatedAreas", e.target.value)} placeholder="comma-separated slugs, e.g. klcc, bangsar" />
            </div>
            <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2.5 md:col-span-2">
              <div>
                <Label htmlFor="na-ai" className="text-sm">AI summary</Label>
                <p className="text-xs text-muted-foreground">Marks this entry as machine-generated from research sources.</p>
              </div>
              <Switch id="na-ai" checked={form.aiSummary} onCheckedChange={(v) => setField("aiSummary", v)} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingRow ? "Save changes" : "Create entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete dialog */}
      <AlertDialog open={deleteRow !== null} onOpenChange={(o) => { if (!o) setDeleteRow(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">Delete this news entry?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteRow ? `"${deleteRow.title}" will be permanently removed. This cannot be undone.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => deleteRow && remove(deleteRow)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
