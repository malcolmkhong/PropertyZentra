"use client";

/** Admin blog manager: create / edit blog post editor dialog. */
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { labelize } from "@/lib/core/format";
import { STATUSES, wordsOf, type BlogPostRow, type FormState, type SetBlogField } from "./blog-types";

export function BlogPostDialog({
  open,
  onClose,
  editingRow,
  form,
  setField,
  onSlugChange,
  categoryOptions,
  saving,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  editingRow: BlogPostRow | null;
  form: FormState;
  setField: SetBlogField;
  onSlugChange: (value: string) => void;
  categoryOptions: string[];
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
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
            <Input id="bp-slug" value={form.slug} onChange={(e) => onSlugChange(e.target.value)} placeholder="auto-generated-from-title" className="font-mono text-xs" />
            <p className="text-xs text-muted-foreground">Auto-generated from the title. Edit only if needed.</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-category">Category *</Label>
            <Select value={form.category} onValueChange={(v) => setField("category", v)}>
              <SelectTrigger id="bp-category" aria-label="Category">
                <SelectValue placeholder="Pick a category" />
              </SelectTrigger>
              <SelectContent>
                {categoryOptions.map((option) => (
                  <SelectItem key={option} value={option}>{option}</SelectItem>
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
                {STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>{labelize(status)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bp-scheduled">Scheduled at (Malaysia time)</Label>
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
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={onSave} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingRow ? "Save changes" : "Create post"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
