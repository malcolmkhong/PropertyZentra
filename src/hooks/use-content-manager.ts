"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER, slugify } from "@/lib/core/format";

type ContentRow = { id: string; title: string };
type ContentForm = { title: string; slug: string };

/**
 * List + editor state of an admin content screen (blog posts, news entries): a client-paged list
 * (`GET endpoint?page&pageSize&q&status&category` → `{ items, total }`) with debounced search and
 * status / category filters, row updates and deletes, and a create / edit form whose slug follows
 * the title until the slug is edited by hand. Starts from the server-rendered first page.
 */
export function useContentManager<Row extends ContentRow, Form extends ContentForm>({
  endpoint,
  pageSize,
  initialItems,
  initialTotal,
  loadError,
  emptyForm,
  formFromRow,
}: {
  endpoint: string;
  pageSize: number;
  initialItems: Row[];
  initialTotal: number;
  /** Toast text when loading fails without a server message, e.g. "Failed to load posts". */
  loadError: string;
  /** Form state before any editor was opened. */
  emptyForm: Form;
  formFromRow: (row: Row) => Form;
}) {
  const [items, setItems] = useState<Row[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatusFilter] = useState(ALL_FILTER);
  const [category, setCategoryFilter] = useState(ALL_FILTER);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [editing, setEditing] = useState<"new" | Row | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search) params.set("q", search);
      if (status !== ALL_FILTER) params.set("status", status);
      if (category !== ALL_FILTER) params.set("category", category);
      const data = await apiJson<{ items: Row[]; total: number }>(`${endpoint}?${params.toString()}`);
      setItems(data.items);
      setTotal(data.total);
    } catch (error) {
      toast.error(errorMessage(error, loadError));
    } finally {
      setLoading(false);
    }
  }, [endpoint, pageSize, loadError, search, status, category, page]);

  // reload whenever the query changes, but not on mount (the server rendered page 1)
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    void load();
  }, [load]);

  // debounced search: apply the typed text and go back to page 1 together (one reload)
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  function setStatus(value: string) {
    setStatusFilter(value);
    setPage(1);
  }

  function setCategory(value: string) {
    setCategoryFilter(value);
    setPage(1);
  }

  /** PATCH one row, toast `successMessage`, reload the page. */
  async function patchRow(row: Row, body: Record<string, unknown>, successMessage: string) {
    try {
      await apiJson(`${endpoint}/${row.id}`, { method: "PATCH", body: JSON.stringify(body) });
      toast.success(successMessage);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Update failed"));
    }
  }

  /** DELETE one row; `onDeleted` runs after the success toast, before the reload. */
  async function removeRow(row: Row, onDeleted: () => void) {
    try {
      await apiJson(`${endpoint}/${row.id}`, { method: "DELETE" });
      toast.success(`Deleted "${row.title}"`);
      onDeleted();
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Delete failed"));
    }
  }

  function openNew(initialForm: Form) {
    setForm(initialForm);
    setSlugTouched(false);
    setEditing("new");
  }

  function openEdit(row: Row) {
    setForm(formFromRow(row));
    setSlugTouched(true);
    setEditing(row);
  }

  /** Set one form field; while the slug was never edited by hand it follows the title. */
  function setField<Key extends keyof Form>(key: Key, value: Form[Key]) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "title" && !slugTouched) next.slug = slugify(String(value));
      return next;
    });
  }

  /** Slug typed by hand: stop deriving it from the title. */
  function setSlugByHand(slug: string) {
    setSlugTouched(true);
    setField("slug", slug as Form["slug"]);
  }

  /** POST (new) or PATCH (edit) `payload`, close the editor and reload. */
  async function saveForm(payload: Record<string, unknown>, messages: { created: string; updated: string }) {
    setSaving(true);
    try {
      if (editing === "new") {
        await apiJson(endpoint, { method: "POST", body: JSON.stringify(payload) });
        toast.success(messages.created);
      } else if (editing) {
        await apiJson(`${endpoint}/${editing.id}`, { method: "PATCH", body: JSON.stringify(payload) });
        toast.success(messages.updated);
      }
      setEditing(null);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Save failed"));
    } finally {
      setSaving(false);
    }
  }

  return {
    items,
    total,
    page,
    setPage,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    loading,
    searchInput,
    setSearchInput,
    status,
    setStatus,
    category,
    setCategory,
    patchRow,
    removeRow,
    editing,
    editingRow: editing && editing !== "new" ? editing : null,
    closeEditor: () => setEditing(null),
    form,
    setField,
    setSlugByHand,
    openNew,
    openEdit,
    saving,
    saveForm,
  };
}
