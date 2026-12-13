"use client";

/** Admin blog manager: list state, filters, pagination, status transitions, scheduling and editor / delete flows. */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PagePager } from "@/components/admin/table-pagination";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useContentManager } from "@/hooks/use-content-manager";
import { formatDateTime, labelize, splitList } from "@/lib/core/format";
import {
  EMPTY_FORM,
  formFromRow,
  PAGE_SIZE,
  malaysiaInputToIso,
  toMalaysiaInput,
  type BlogPostRow,
  type FormState,
} from "./blog-types";
import { BlogToolbar } from "./blog-toolbar";
import { BlogTable } from "./blog-table";
import { BlogPostDialog } from "./blog-post-dialog";
import { BlogScheduleDialog } from "./blog-schedule-dialog";

export type { BlogPostRow } from "./blog-types";

export function BlogManager({
  initialItems,
  initialTotal,
  categories,
}: {
  initialItems: BlogPostRow[];
  initialTotal: number;
  categories: string[];
}) {
  const manager = useContentManager<BlogPostRow, FormState>({
    endpoint: "/api/admin/blog",
    pageSize: PAGE_SIZE,
    initialItems,
    initialTotal,
    loadError: "Failed to load posts",
    emptyForm: EMPTY_FORM,
    formFromRow,
  });
  const { editing, form, patchRow } = manager;

  const [scheduleRow, setScheduleRow] = useState<BlogPostRow | null>(null);
  const [scheduleAt, setScheduleAt] = useState("");
  const [deleteRow, setDeleteRow] = useState<BlogPostRow | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const categoryOptions = useMemo(() => {
    const options = new Set(categories.filter(Boolean));
    if (editing && typeof editing !== "string" && editing.category) options.add(editing.category);
    if (editing === "new" && form.category) options.add(form.category);
    return Array.from(options).sort();
  }, [categories, editing, form.category]);

  function openNew() {
    manager.openNew({ ...EMPTY_FORM, category: categories[0] ?? "Malaysia Property Market" });
  }

  async function save() {
    if (!form.title.trim()) { toast.error("Title is required"); return; }
    if (!form.category) { toast.error("Category is required"); return; }
    if (!form.excerpt.trim()) { toast.error("Excerpt is required"); return; }
    if (!form.content.trim()) { toast.error("Content is required"); return; }
    if (form.status === "SCHEDULED" && !form.scheduledAt) { toast.error("Pick a schedule date for scheduled posts"); return; }
    await manager.saveForm(
      {
        title: form.title.trim(),
        slug: form.slug.trim() || undefined,
        category: form.category,
        excerpt: form.excerpt.trim(),
        content: form.content,
        cover: form.cover.trim() || null,
        author: form.author.trim() || "PropertyZentra Editorial",
        status: form.status,
        tags: splitList(form.tags),
        relatedAreas: splitList(form.relatedAreas),
        references: form.references,
        seoTitle: form.seoTitle.trim() || null,
        seoDescription: form.seoDescription.trim() || null,
        scheduledAt: form.status === "SCHEDULED" ? malaysiaInputToIso(form.scheduledAt) : null,
      },
      { created: "Post created", updated: "Post saved — a new version was archived if title or content changed" }
    );
  }

  function transition(row: BlogPostRow, next: string) {
    const extra: Record<string, unknown> = {};
    if (next === "PUBLISHED") extra.publishedAt = new Date().toISOString();
    void patchRow(row, { status: next, ...extra }, `Status updated: ${labelize(next)}`);
  }

  function openSchedule(row: BlogPostRow) {
    setScheduleRow(row);
    setScheduleAt(toMalaysiaInput(row.scheduledAt) || toMalaysiaInput(new Date(Date.now() + 3600000).toISOString()));
  }

  function confirmSchedule() {
    if (!scheduleRow) return;
    if (!scheduleAt) { toast.error("Pick a date and time"); return; }
    const scheduledAt = malaysiaInputToIso(scheduleAt);
    if (!scheduledAt) { toast.error("Invalid date"); return; }
    void patchRow(scheduleRow, { status: "SCHEDULED", scheduledAt }, `Scheduled for ${formatDateTime(scheduledAt)}`);
    setScheduleRow(null);
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <BlogToolbar
        search={manager.searchInput}
        onSearchChange={manager.setSearchInput}
        status={manager.status}
        onStatusChange={manager.setStatus}
        category={manager.category}
        onCategoryChange={manager.setCategory}
        categories={categories}
        total={manager.total}
        loading={manager.loading}
        onNew={openNew}
      />

      {/* Table */}
      <BlogTable
        items={manager.items}
        expanded={expanded}
        onToggleExpanded={(id) => setExpanded((current) => (current === id ? null : id))}
        onNew={openNew}
        onEdit={manager.openEdit}
        onTransition={transition}
        onSchedule={openSchedule}
        onDelete={setDeleteRow}
      />

      {/* Pagination */}
      <PagePager page={manager.page} totalPages={manager.totalPages} onPageChange={manager.setPage} />

      {/* Editor dialog */}
      <BlogPostDialog
        open={editing !== null}
        onClose={manager.closeEditor}
        editingRow={manager.editingRow}
        form={form}
        setField={manager.setField}
        onSlugChange={manager.setSlugByHand}
        categoryOptions={categoryOptions}
        saving={manager.saving}
        onSave={save}
      />

      {/* Schedule dialog */}
      <BlogScheduleDialog
        row={scheduleRow}
        scheduleAt={scheduleAt}
        onScheduleAtChange={setScheduleAt}
        onClose={() => setScheduleRow(null)}
        onConfirm={confirmSchedule}
      />

      {/* Delete dialog */}
      <ConfirmDialog
        open={deleteRow !== null}
        onOpenChange={(open) => { if (!open) setDeleteRow(null); }}
        title="Delete this post?"
        titleClassName="font-serif"
        description={
          deleteRow
            ? `"${deleteRow.title}" and its ${deleteRow.versions.length} archived version${deleteRow.versions.length === 1 ? "" : "s"} will be permanently removed. This cannot be undone.`
            : ""
        }
        onConfirm={() => deleteRow && manager.removeRow(deleteRow, () => setDeleteRow(null))}
      />
    </div>
  );
}
