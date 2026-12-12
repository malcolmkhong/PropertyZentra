"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import type { CalendarEntryInput, CalendarItem, CalendarItemKind } from "../types";
import { datetimeLocalToIso, datetimeLocalValue, kindLabel } from "../lib/calendar-utils";

const KINDS: CalendarItemKind[] = ["PERSONAL", "MEETING", "MILESTONE", "BUSY", "OWN_ENTRY"];

export function CalendarEntryDialog({
  open,
  onOpenChange,
  initial,
  role,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: CalendarItem | null;
  role: "member" | "investor" | "agent";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [kind, setKind] = useState<CalendarItemKind>(initial?.kind ?? (role === "agent" ? "OWN_ENTRY" : role === "investor" ? "MILESTONE" : "PERSONAL"));
  const [title, setTitle] = useState(initial?.title ?? "");
  const [startsAt, setStartsAt] = useState(initial ? datetimeLocalValue(initial.date) : "");
  const [endsAt, setEndsAt] = useState(initial?.endDate ? datetimeLocalValue(initial.endDate) : "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [notes, setNotes] = useState(initial?.note ?? "");

  function close(next: boolean) {
    if (pending) return;
    onOpenChange(next);
  }

  async function submit() {
    const payload: CalendarEntryInput = {
      kind,
      title,
      startsAt: datetimeLocalToIso(startsAt),
      endsAt: endsAt ? datetimeLocalToIso(endsAt) : null,
      location: location || null,
      notes: notes || null,
    };
    const isEdit = initial?.source === "ENTRY";
    startTransition(async () => {
      try {
        await apiJson(
          isEdit ? `/api/calendar/entries/${initial.id}` : "/api/calendar/entries",
          { method: isEdit ? "PATCH" : "POST", body: JSON.stringify(payload) },
          isEdit ? "Could not update the entry." : "Could not add the entry.",
        );
        toast.success(isEdit ? "Calendar entry updated" : "Calendar entry added");
        close(false);
        router.refresh();
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not save the calendar entry."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{initial?.source === "ENTRY" ? "Edit calendar entry" : "Add calendar entry"}</DialogTitle>
          <DialogDescription>Your own entry. It stays private to your calendar.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="entry-kind">Type</Label>
            <select
              id="entry-kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as CalendarItemKind)}
              className="mt-1.5 w-full rounded-md border bg-background px-3 py-2 text-sm"
            >
              {(role === "agent" ? (["OWN_ENTRY", "MEETING", "BUSY"] as const) : KINDS).map((value) => (
                <option key={value} value={value}>{kindLabel(value)}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="entry-title">Title</Label>
            <Input id="entry-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Loan discussion" maxLength={120} className="mt-1.5" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="entry-start">Starts</Label>
              <Input id="entry-start" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="entry-end">Ends (optional)</Label>
              <Input id="entry-end" type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="mt-1.5" />
            </div>
          </div>
          <div>
            <Label htmlFor="entry-location">Location (optional)</Label>
            <Input id="entry-location" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Online, office, property area…" maxLength={200} className="mt-1.5" />
          </div>
          <div>
            <Label htmlFor="entry-notes">Notes (optional)</Label>
            <Textarea id="entry-notes" value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} maxLength={1000} className="mt-1.5" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={pending}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={pending || title.trim().length < 2 || !startsAt}>Save entry</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
