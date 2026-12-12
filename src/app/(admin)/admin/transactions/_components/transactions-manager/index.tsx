"use client";

/** Admin transactions manager: list state, filters, fetching, create and delete actions; composes toolbar, table and dialogs. */
import { useState } from "react";
import { toast } from "sonner";
import { TablePagination } from "@/components/admin/table-pagination";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useConfirmDelete } from "@/hooks/use-confirm-delete";
import { usePagedList } from "@/hooks/use-paged-list";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER, formatDate, formatRM, malaysiaIsoDate, selectionOrNull, toIntOrNull, toNumberOrNull } from "@/lib/core/format";
import {
  EMPTY_FORM,
  toTransactionListItem,
  PAGE_SIZE,
  type ApiTransaction,
  type AreaOption,
  type TransactionFormState,
  type TransactionListItem,
} from "./transactions-types";
import { TransactionsToolbar } from "./transactions-toolbar";
import { TransactionsTable } from "./transactions-table";
import { TransactionFormDialog } from "./transaction-form-dialog";

export type { AreaOption, TransactionListItem } from "./transactions-types";

export function TransactionsManager({
  initialItems,
  initialTotal,
  areas,
}: {
  initialItems: TransactionListItem[];
  initialTotal: number;
  areas: AreaOption[];
}) {
  const [areaFilter, setAreaFilter] = useState(ALL_FILTER);
  const [typeFilter, setTypeFilter] = useState(ALL_FILTER);
  const [fromFilter, setFromFilter] = useState("");
  const [toFilter, setToFilter] = useState("");

  const list = usePagedList<TransactionListItem, ApiTransaction>({
    endpoint: "/api/admin/transactions",
    pageSize: PAGE_SIZE,
    filters: { area: areaFilter, type: typeFilter, from: fromFilter, to: toFilter },
    initialItems,
    initialTotal,
    mapItem: toTransactionListItem,
    loadError: "Failed to load transactions",
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<TransactionFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const deletion = useConfirmDelete<TransactionListItem>({
    url: (row) => `/api/admin/transactions/${row.id}`,
    successMessage: "Transaction deleted",
    onDeleted: () => void list.fetchPage(list.page),
  });

  const setField = <K extends keyof TransactionFormState>(key: K, value: TransactionFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, date: malaysiaIsoDate(new Date()) });
    setFormError(null);
    setDialogOpen(true);
  };

  const submit = async () => {
    const missing: string[] = [];
    if (!form.date) missing.push("Date");
    if (toNumberOrNull(form.price) === null) missing.push("Price");
    if (toNumberOrNull(form.size) === null) missing.push("Size");
    if (missing.length > 0) {
      setFormError(`Please fill in the required fields: ${missing.join(", ")}`);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        date: form.date,
        price: toNumberOrNull(form.price),
        size: toNumberOrNull(form.size),
        propertyType: form.propertyType,
        tenure: selectionOrNull(form.tenure),
        bedrooms: toIntOrNull(form.bedrooms),
        address: form.address.trim() || null,
        projectName: form.projectName.trim() || null,
        areaId: selectionOrNull(form.areaId),
        state: form.state.trim() || null,
        source: form.source.trim() || "NAPIC (sample)",
        isSample: form.isSample,
      };
      await apiJson("/api/admin/transactions", { method: "POST", body: JSON.stringify(body) }, "Save failed");
      toast.success("Transaction recorded");
      setDialogOpen(false);
      void list.fetchPage(1);
    } catch (err) {
      const message = errorMessage(err, "Save failed");
      setFormError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border bg-card shadow-sm">
      {/* Toolbar */}
      <TransactionsToolbar
        areas={areas}
        areaFilter={areaFilter}
        onAreaFilterChange={setAreaFilter}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        fromFilter={fromFilter}
        onFromFilterChange={setFromFilter}
        toFilter={toFilter}
        onToFilterChange={setToFilter}
        onCreate={openCreate}
      />

      {/* Table */}
      <TransactionsTable items={list.items} loading={list.loading} onDelete={deletion.setTarget} />

      {/* Pagination */}
      <TablePagination
        total={list.total}
        page={list.page}
        pageSize={PAGE_SIZE}
        totalPages={list.totalPages}
        loading={list.loading}
        onPageChange={(page) => void list.fetchPage(page)}
      />

      {/* Create dialog */}
      <TransactionFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        form={form}
        setField={setField}
        formError={formError}
        saving={saving}
        onSubmit={submit}
        areas={areas}
      />

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deletion.target !== null}
        onOpenChange={(open) => !open && deletion.setTarget(null)}
        title="Delete this transaction?"
        description={
          deletion.target
            ? `The ${formatRM(deletion.target.price)} record from ${formatDate(deletion.target.date)} will be permanently removed.`
            : ""
        }
        pending={deletion.deleting}
        onConfirm={() => void deletion.confirm()}
      />
    </div>
  );
}
