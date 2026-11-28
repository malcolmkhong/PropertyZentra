"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CalendarClock, ChevronDown, ChevronRight, FileText, Loader2, MoreHorizontal,
  Pencil, Plus, Trash2,
} from "lucide-react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { formatDateTime, timeAgo, parseList, labelize } from "@/lib/format";
import { cn } from "@/lib/utils";

type VersionRow = {
  id: string;
  version: number;
  title: string;
  content: string;
  editedBy: string | null;
  createdAt: string;
};

export type BlogPostRow = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  cover: string | null;
  category: string;
  tags: string | null;
  author: string;
  status: string;
  scheduledAt: string | null;
  version: number;
  seoTitle: string | null;
  seoDescription: string | null;
  readingMinutes: number | null;
  references: string | null;
  relatedAreas: string | null;
  views: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  versions: VersionRow[];
};

const STATUSES = ["DRAFT", "IN_REVIEW", "APPROVED", "SCHEDULED", "PUBLISHED", "ARCHIVED"];
const PAGE_SIZE = 20;

const STATUS_BADGE: Record<string, string> = {
  DRAFT: "border-transparent bg-muted text-muted-foreground",
  IN_REVIEW: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  APPROVED: "",
  PUBLISHED: "border-transparent bg-emerald-700 text-white",
  SCHEDULED: "border-transparent bg-charcoal text-white",
  ARCHIVED: "border-transparent bg-muted text-muted-foreground",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={cn(STATUS_BADGE[status])}>
      {labelize(status)}
    </Badge>
  );
}

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

function toLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function wordsOf(content: string): number {
  return content.trim().split(/\s+/).filter(Boolean).length;
}

function referencesToText(json: string | null): string {
  const rows = parseList<{ label: string; url: string }>(json);
  return rows.map((r) => `${r.label} | ${r.url}`).join("\n");
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

type FormState = {
  title: string; slug: string; category: string; excerpt: string; content: string;
  cover: string; tags: string; author: string; status: string; scheduledAt: string;
  seoTitle: string; seoDescription: string; references: string; relatedAreas: string;
};

const EMPTY_FORM: FormState = {
  title: "", slug: "", category: "", excerpt: "", content: "", cover: "", tags: "",
  author: "RumahIQ Editorial", status: "DRAFT", scheduledAt: "", seoTitle: "", seoDescription: "",
  references: "", relatedAreas: "",
};

function formFromRow(row: BlogPostRow): FormState {
  return {
    title: row.title, slug: row.slug, category: row.category, excerpt: row.excerpt,
    content: row.content, cover: row.cover ?? "", tags: parseList<string>(row.tags).join(", "),
    author: row.author, status: row.status, scheduledAt: toLocalInput(row.scheduledAt),
    seoTitle: row.seoTitle ?? "", seoDescription: row.seoDescription ?? "",
    references: referencesToText(row.references), relatedAreas: parseList<string>(row.relatedAreas).join(", "),
  };
}

export function BlogManager({
  initialItems,
  initialTotal,
  categories,
}: {
  initialItems: BlogPostRow[];
  initialTotal: number;
  categories: string[];
}) {
  const [items, setItems] = useState<BlogPostRow[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [category, setCategory] = useState("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [editing, setEditing] = useState<"new" | BlogPostRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scheduleRow, setScheduleRow] = useState<BlogPostRow | null>(null);
  const [scheduleAt, setScheduleAt] = useState("");
  const [deleteRow, setDeleteRow] = useState<BlogPostRow | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const mounted = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) qs.set("q", q);
      if (status !== "ALL") qs.set("status", status);
      if (category !== "ALL") qs.set("category", category);
      const data = await apiJson<{ items: BlogPostRow[]; total: number }>(`/api/admin/blog?${qs.toString()}`);
      setItems(data.items);
      setTotal(data.total);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load posts");
    } finally {
      setLoading(false);
    }
  }, [q, status, category, page]);

  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    load();
  }, [load]);

  // debounced search
  useEffect(() => {
    const t = setTimeout(() => { setQ(qInput); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [qInput]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const categoryOptions = useMemo(() => {
    const set = new Set(categories.filter(Boolean));
    if (editing && typeof editing !== "string" && editing.category) set.add(editing.category);
    if (editing === "new" && form.category) set.add(form.category);
    return Array.from(set).sort();
  }, [categories, editing, form.category]);

  function openNew() {
    setForm({ ...EMPTY_FORM, category: categories[0] ?? "Malaysia Property Market" });
    setSlugTouched(false);
    setEditing("new");
  }

  function openEdit(row: BlogPostRow) {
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
    if (!form.category) { toast.error("Category is required"); return; }
    if (!form.excerpt.trim()) { toast.error("Excerpt is required"); return; }
    if (!form.content.trim()) { toast.error("Content is required"); return; }
    if (form.status === "SCHEDULED" && !form.scheduledAt) { toast.error("Pick a schedule date for scheduled posts"); return; }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        slug: form.slug.trim() || undefined,
        category: form.category,
        excerpt: form.excerpt.trim(),
        content: form.content,
        cover: form.cover.trim() || null,
        author: form.author.trim() || "RumahIQ Editorial",
        status: form.status,
        tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
        relatedAreas: form.relatedAreas.split(",").map((t) => t.trim()).filter(Boolean),
        references: form.references,
        seoTitle: form.seoTitle.trim() || null,
        seoDescription: form.seoDescription.trim() || null,
        scheduledAt: form.status === "SCHEDULED" && form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
      };
      if (editing === "new") {
        await apiJson("/api/admin/blog", { method: "POST", body: JSON.stringify(payload) });
        toast.success("Post created");
      } else if (editing) {
        await apiJson(`/api/admin/blog/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success("Post saved — a new version was archived if title or content changed");
      }
      setEditing(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function patch(row: BlogPostRow, body: Record<string, unknown>, successMsg: string) {
    try {
      await apiJson(`/api/admin/blog/${row.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast.success(successMsg);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  }

  async function remove(row: BlogPostRow) {
    try {
      await apiJson(`/api/admin/blog/${row.id}`, { method: "DELETE" });
      toast.success(`Deleted "${row.title}"`);
      setDeleteRow(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  }

  function transition(row: BlogPostRow, next: string) {
    const extra: Record<string, unknown> = {};
    if (next === "PUBLISHED") extra.publishedAt = new Date().toISOString();
    patch(row, { status: next, ...extra }, `Status updated: ${labelize(next)}`);
  }

  function confirmSchedule() {
    if (!scheduleRow) return;
    if (!scheduleAt) { toast.error("Pick a date and time"); return; }
    const iso = new Date(scheduleAt);
    if (Number.isNaN(iso.getTime())) { toast.error("Invalid date"); return; }
    patch(scheduleRow, { status: "SCHEDULED", scheduledAt: iso.toISOString() }, `Scheduled for ${formatDateTime(iso.toISOString())}`);
    setScheduleRow(null);
  }

  const editingRow = editing && editing !== "new" ? editing : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Input
          value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          placeholder="Search title, slug or author"
          className="h-9 w-full md:w-64"
          aria-label="Search posts"
        />
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="h-9 w-full md:w-44" aria-label="Filter by status">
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
          <SelectTrigger className="h-9 w-full md:w-56" aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2 md:ml-auto">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {total} post{total === 1 ? "" : "s"}
            {loading && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin" />}
          </span>
          <Button onClick={openNew} className="h-9">
            <Plus className="h-4 w-4" /> New post
          </Button>
        </div>
      </div>

      {/* Table */}
      {items.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No posts found"
          description="Adjust the filters or create a new blog post to get started."
          action={<Button onClick={openNew}><Plus className="h-4 w-4" /> New post</Button>}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="min-w-[920px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[28%]">Title</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Author</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Ver.</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead>Published</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="w-[110px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <div className="flex items-start gap-1">
                      <button
                        type="button"
                        onClick={() => setExpanded((cur) => (cur === row.id ? null : row.id))}
                        className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={expanded === row.id ? "Hide version history" : "Show version history"}
                        aria-expanded={expanded === row.id}
                      >
                        {expanded === row.id ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      </button>
                      <div className="min-w-0">
                        <p className="max-w-[280px] truncate text-sm font-medium" title={row.title}>{row.title}</p>
                        <p className="max-w-[280px] truncate text-xs text-muted-foreground">/{row.slug}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{row.category}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{row.author}</TableCell>
                  <TableCell><StatusBadge status={row.status} /></TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-xs">v{row.version}</Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">{row.views.toLocaleString("en-MY")}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.publishedAt ? formatDateTime(row.publishedAt) : "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground" title={formatDateTime(row.updatedAt)}>{timeAgo(row.updatedAt)}</TableCell>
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
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuLabel>Status transitions</DropdownMenuLabel>
                          {row.status !== "IN_REVIEW" && (
                            <DropdownMenuItem onClick={() => transition(row, "IN_REVIEW")}>Send to review</DropdownMenuItem>
                          )}
                          {row.status === "IN_REVIEW" && (
                            <DropdownMenuItem onClick={() => transition(row, "APPROVED")}>Approve</DropdownMenuItem>
                          )}
                          {row.status !== "PUBLISHED" && (
                            <DropdownMenuItem onClick={() => transition(row, "PUBLISHED")}>Publish now</DropdownMenuItem>
                          )}
                          {row.status !== "SCHEDULED" && row.status !== "PUBLISHED" && (
                            <DropdownMenuItem
                              onClick={() => { setScheduleRow(row); setScheduleAt(toLocalInput(row.scheduledAt) || toLocalInput(new Date(Date.now() + 3600000).toISOString())); }}
                            >
                              <CalendarClock className="h-3.5 w-3.5" /> Schedule...
                            </DropdownMenuItem>
                          )}
                          {row.status !== "ARCHIVED" && (
                            <DropdownMenuItem onClick={() => transition(row, "ARCHIVED")}>Archive</DropdownMenuItem>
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

              {/* Version history expandable rows */}
              {items.filter((r) => r.id === expanded).map((row) => (
                <TableRow key={`${row.id}-versions`} className="hover:bg-transparent">
                  <TableCell colSpan={9} className="bg-muted/40">
                    <div className="flex items-center gap-2 pb-2">
                      <History className="h-3.5 w-3.5 text-bronze" />
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Version history</p>
                      <Badge variant="outline" className="font-mono text-[10px]">current v{row.version}</Badge>
                    </div>
                    {row.versions.length === 0 ? (
                      <p className="pb-1 text-sm text-muted-foreground">
                        No archived versions yet. A version snapshot is captured automatically whenever the title or content changes.
                      </p>
                    ) : (
                      <ul className="flex flex-col gap-1.5 pb-1">
                        {row.versions.map((v) => (
                          <li key={v.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-md border bg-card px-3 py-2">
                            <Badge variant="outline" className="font-mono text-[10px]">v{v.version}</Badge>
                            <span className="text-xs text-muted-foreground">{formatDateTime(v.createdAt)}</span>
                            <span className="text-xs text-muted-foreground">by {v.editedBy ?? "unknown"}</span>
                            <span className="min-w-0 flex-1 truncate text-xs text-foreground/80" title={v.content}>
                              {v.content.slice(0, 80)}{v.content.length > 80 ? "..." : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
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
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle className="font-serif">{editingRow ? `Edit post: ${editingRow.title}` : "New blog post"}</DialogTitle>
            <DialogDescription>
              Markdown is supported in content. Saving an edited title or content archives the previous version automatically.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="bp-title">Title *</Label>
              <Input id="bp-title" value={form.title} onChange={(e) => setField("title", e.target.value)} placeholder="Post title" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-slug">Slug</Label>
              <Input id="bp-slug" value={form.slug} onChange={(e) => { setSlugTouched(true); setField("slug", e.target.value); }} placeholder="auto-generated-from-title" className="font-mono text-xs" />
              <p className="text-xs text-muted-foreground">Auto-generated from the title. Edit only if needed.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-category">Category *</Label>
              <Select value={form.category} onValueChange={(v) => setField("category", v)}>
                <SelectTrigger id="bp-category" aria-label="Category">
                  <SelectValue placeholder="Pick a category" />
                </SelectTrigger>
                <SelectContent>
                  {categoryOptions.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-author">Author</Label>
              <Input id="bp-author" value={form.author} onChange={(e) => setField("author", e.target.value)} />
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="bp-excerpt">Excerpt *</Label>
              <Textarea id="bp-excerpt" rows={2} value={form.excerpt} onChange={(e) => setField("excerpt", e.target.value)} placeholder="Short summary shown in listings and search results" />
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="bp-content">Content *</Label>
                <span className="text-xs text-muted-foreground">
                  {wordsOf(form.content)} words — ~{Math.max(1, Math.round(wordsOf(form.content) / 200))} min read (auto)
                </span>
              </div>
              <Textarea
                id="bp-content"
                rows={12}
                className="font-mono text-xs"
                value={form.content}
                onChange={(e) => setField("content", e.target.value)}
                placeholder="Write the article body. Markdown supported: ## headings, tables, lists"
              />
              <p className="text-xs text-muted-foreground">Markdown supported: ## headings, tables, lists</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-cover">Cover image URL</Label>
              <Input id="bp-cover" value={form.cover} onChange={(e) => setField("cover", e.target.value)} placeholder="https://..." />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-tags">Tags</Label>
              <Input id="bp-tags" value={form.tags} onChange={(e) => setField("tags", e.target.value)} placeholder="comma, separated, tags" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-status">Status</Label>
              <Select value={form.status} onValueChange={(v) => setField("status", v)}>
                <SelectTrigger id="bp-status" aria-label="Status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-scheduled">Scheduled at</Label>
              <Input
                id="bp-scheduled"
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(e) => setField("scheduledAt", e.target.value)}
                disabled={form.status !== "SCHEDULED"}
                aria-disabled={form.status !== "SCHEDULED"}
              />
              {form.status !== "SCHEDULED" && <p className="text-xs text-muted-foreground">Enabled when status is Scheduled.</p>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-seo-title">SEO title</Label>
              <Input id="bp-seo-title" value={form.seoTitle} onChange={(e) => setField("seoTitle", e.target.value)} placeholder="Overrides the default title tag" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-seo-desc">SEO description</Label>
              <Input id="bp-seo-desc" value={form.seoDescription} onChange={(e) => setField("seoDescription", e.target.value)} placeholder="Meta description (max ~155 chars)" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bp-related">Related areas</Label>
              <Input id="bp-related" value={form.relatedAreas} onChange={(e) => setField("relatedAreas", e.target.value)} placeholder="comma-separated slugs, e.g. klcc, mont-kiara" />
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="bp-refs">References</Label>
              <Textarea
                id="bp-refs"
                rows={3}
                className="font-mono text-xs"
                value={form.references}
                onChange={(e) => setField("references", e.target.value)}
                placeholder={"BNM statement | https://www.bnm.gov.my/...\nNAPIC release | https://napic.jpph.gov.my/..."}
              />
              <p className="text-xs text-muted-foreground">One per line: Label | https://url</p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingRow ? "Save changes" : "Create post"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule dialog */}
      <Dialog open={scheduleRow !== null} onOpenChange={(o) => { if (!o) setScheduleRow(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-serif">Schedule publication</DialogTitle>
            <DialogDescription>
              {scheduleRow ? `"${scheduleRow.title}" will move to Scheduled and publish at the chosen time.` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-schedule-at">Publish at</Label>
            <Input id="bp-schedule-at" type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setScheduleRow(null)}>Cancel</Button>
            <Button onClick={confirmSchedule}>Schedule</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete dialog */}
      <AlertDialog open={deleteRow !== null} onOpenChange={(o) => { if (!o) setDeleteRow(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">Delete this post?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteRow ? `"${deleteRow.title}" and its ${deleteRow.versions.length} archived version${deleteRow.versions.length === 1 ? "" : "s"} will be permanently removed. This cannot be undone.` : ""}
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
