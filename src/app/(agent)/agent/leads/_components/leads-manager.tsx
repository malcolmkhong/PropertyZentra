"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDateTime, labelize } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Loader2, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { cn } from "@/lib/utils";

type Lead = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  source: string;
  status: string;
  interest: string | null;
  notes: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

const TABS = ["NEW", "CONTACTED", "QUALIFIED", "CONVERTED", "LOST"] as const;
const SOURCES = ["MANUAL", "WALK_IN", "REFERRAL", "PORTAL", "OTHER"] as const;

const STATUS_BADGE: Record<string, string> = {
  NEW: "border-bronze-light bg-bronze-100 text-bronze-dark",
  CONTACTED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  QUALIFIED: "border-transparent bg-charcoal text-white",
  CONVERTED: "border-transparent bg-emerald-700 text-white",
  LOST: "border-transparent bg-muted text-muted-foreground",
};

const SOURCE_LABEL: Record<string, string> = {
  MANUAL: "Manual entry",
  WALK_IN: "Walk-in",
  REFERRAL: "Referral",
  PORTAL: "Portal",
  OTHER: "Other",
};

type FormState = {
  name: string;
  email: string;
  phone: string;
  source: string;
  status: string;
  interest: string;
  notes: string;
};

const EMPTY_FORM: FormState = { name: "", email: "", phone: "", source: "MANUAL", status: "NEW", interest: "", notes: "" };

export function LeadsManager({ leads }: { leads: Lead[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [tab, setTab] = useState<(typeof TABS)[number] | "ALL">("ALL");

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Lead | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: leads.length };
    for (const l of leads) c[l.status] = (c[l.status] ?? 0) + 1;
    return c;
  }, [leads]);

  const filtered = useMemo(() => (tab === "ALL" ? leads : leads.filter((l) => l.status === tab)), [leads, tab]);

  function openCreate() {
    setForm(EMPTY_FORM);
    setFormError(null);
    setCreateOpen(true);
  }

  function openEdit(lead: Lead) {
    setForm({
      name: lead.name,
      email: lead.email ?? "",
      phone: lead.phone ?? "",
      source: lead.source,
      status: lead.status,
      interest: lead.interest ?? "",
      notes: lead.notes ?? "",
    });
    setFormError(null);
    setEditTarget(lead);
  }

  function validate(): string | null {
    if (!form.name.trim()) return "Name is required.";
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return "Please enter a valid email address.";
    if (form.phone.trim() && !/^[+\d][\d\s\-()]{5,}$/.test(form.phone.trim())) return "Please enter a valid phone number.";
    return null;
  }

  async function submitForm() {
    const problem = validate();
    if (problem) {
      setFormError(problem);
      return;
    }
    setBusy(true);
    setFormError(null);
    const isEdit = !!editTarget;
    const res = await fetch(isEdit ? `/api/agent/leads/${editTarget!.id}` : "/api/agent/leads", {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) {
      setFormError(data?.error || "Something went wrong. Please try again.");
      return;
    }
    toast.success(isEdit ? "Lead updated" : "Lead created");
    setCreateOpen(false);
    setEditTarget(null);
    startTransition(() => router.refresh());
  }

  async function quickStatus(lead: Lead, status: string) {
    setBusyId(lead.id);
    const res = await fetch(`/api/agent/leads/${lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => null);
    setBusyId(null);
    if (!res.ok) {
      toast.error(data?.error || "Could not update the lead.");
      return;
    }
    toast.success(`Lead moved to ${labelize(status).toLowerCase()}`);
    startTransition(() => router.refresh());
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    const res = await fetch(`/api/agent/leads/${deleteTarget.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      toast.error(data?.error || "Could not delete the lead.");
      return;
    }
    toast.success("Lead deleted");
    setDeleteTarget(null);
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-semibold tracking-tight">Leads pipeline</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Track contacts that are not tied to a listing enquiry — walk-ins, referrals and portal
            messages. Only you can see the leads you create.
          </p>
        </div>
        <Button onClick={openCreate} className="bg-bronze text-white hover:bg-bronze-dark">
          <Plus className="mr-1.5 h-4 w-4" /> New lead
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter leads by status">
        {(["ALL", ...TABS] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              tab === t
                ? "border-bronze bg-bronze text-white"
                : "border-border bg-muted/50 text-muted-foreground hover:text-foreground",
            )}
          >
            {t === "ALL" ? "All" : labelize(t)}
            <span className={cn("rounded-full px-1.5 text-[10px]", tab === t ? "bg-white/20" : "bg-muted")}>
              {counts[t] ?? 0}
            </span>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={leads.length === 0 ? "No leads yet" : "No leads match this filter"}
          description={
            leads.length === 0
              ? "Add walk-in or referral contacts here and move them through your pipeline as you follow up."
              : "Try another status tab, or create a new lead."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[180px]">Contact</TableHead>
                <TableHead className="w-[130px]">Source</TableHead>
                <TableHead>Interest &amp; notes</TableHead>
                <TableHead className="w-[150px]">Status</TableHead>
                <TableHead className="w-[160px]">Updated</TableHead>
                <TableHead className="w-[90px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((lead) => (
                <TableRow key={lead.id} className="align-top">
                  <TableCell>
                    <p className="text-sm font-medium">{lead.name}</p>
                    {lead.email && <p className="truncate text-xs text-muted-foreground">{lead.email}</p>}
                    {lead.phone && <p className="text-xs text-muted-foreground">{lead.phone}</p>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {SOURCE_LABEL[lead.source] ?? lead.source}
                  </TableCell>
                  <TableCell className="max-w-[280px] text-sm">
                    {lead.interest && <p className="text-foreground/90">{lead.interest}</p>}
                    {lead.notes && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{lead.notes}</p>}
                    {!lead.interest && !lead.notes && <span className="text-xs text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell>
                    <Select value={lead.status} onValueChange={(v) => quickStatus(lead, v)} disabled={busyId === lead.id}>
                      <SelectTrigger className="h-8 w-[135px] text-xs" aria-label={`Status for ${lead.name}`}>
                        <span className="flex items-center gap-1.5">
                          {busyId === lead.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Badge variant="outline" className={cn("px-1.5 py-0 text-[10px]", STATUS_BADGE[lead.status])}>
                              {labelize(lead.status)}
                            </Badge>
                          )}
                        </span>
                        <SelectContent>
                          {TABS.map((s) => (
                            <SelectItem key={s} value={s} textValue={labelize(s)}>{labelize(s)}</SelectItem>
                          ))}
                        </SelectContent>
                      </SelectTrigger>
                    </Select>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground" title={String(lead.updatedAt)}>
                    {formatDateTime(lead.updatedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(lead)} aria-label={`Edit ${lead.name}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => setDeleteTarget(lead)}
                        aria-label={`Delete ${lead.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* create / edit dialog */}
      <Dialog open={createOpen || !!editTarget} onOpenChange={(open) => { if (!open) { setCreateOpen(false); setEditTarget(null); } }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editTarget ? `Edit lead — ${editTarget.name}` : "New lead"}</DialogTitle>
            <DialogDescription>
              {editTarget ? "Update the contact details or move the lead through your pipeline." : "Add a contact to your private pipeline. Fields other than name are optional."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="lead-name">Name *</Label>
              <Input id="lead-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Ahmad Zulkifli" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="lead-email">Email</Label>
                <Input id="lead-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="optional" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="lead-phone">Phone</Label>
                <Input id="lead-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="optional" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="lead-source">Source</Label>
                <Select value={form.source} onValueChange={(v) => setForm((f) => ({ ...f, source: v }))}>
                  <SelectTrigger id="lead-source" aria-label="Lead source"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SOURCES.map((s) => (
                      <SelectItem key={s} value={s} textValue={SOURCE_LABEL[s]}>{SOURCE_LABEL[s]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="lead-status">Status</Label>
                <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                  <SelectTrigger id="lead-status" aria-label="Lead status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TABS.map((s) => (
                      <SelectItem key={s} value={s} textValue={labelize(s)}>{labelize(s)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="lead-interest">Looking for</Label>
              <Input id="lead-interest" value={form.interest} onChange={(e) => setForm((f) => ({ ...f, interest: e.target.value }))} placeholder="e.g. 3-bedroom condo in Mont Kiara, RM 700k budget" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="lead-notes">Follow-up notes</Label>
              <Textarea id="lead-notes" rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Call back Thursday; prefers WhatsApp…" />
            </div>
            {formError && <p className="text-xs text-destructive" role="alert">{formError}</p>}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setCreateOpen(false); setEditTarget(null); }} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submitForm} disabled={busy} className="bg-bronze text-white hover:bg-bronze-dark">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editTarget ? "Save changes" : "Create lead"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* delete confirm */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete lead</DialogTitle>
            <DialogDescription>
              Remove <span className="font-medium text-foreground">{deleteTarget?.name}</span> from your
              pipeline? This cannot be undone and does not affect any enquiries they may have submitted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={busy}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete lead
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
