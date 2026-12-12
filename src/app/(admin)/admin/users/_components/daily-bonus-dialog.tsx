"use client";

/**
 * "Extra daily AI messages" for one member (G11): what they have now, and a form to give 1–1000
 * extra messages a day — permanently or until a Malaysia date (inclusive) — or take them away.
 * Uses /api/admin/users/[id]/daily-bonus (GET / PUT / DELETE; rules in src/lib/services/daily-bonus.ts,
 * which also tells the member through the bell). Members only: the users list offers it for USER.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { malaysiaIsoDate } from "@/lib/core/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FormErrorBanner, FormField } from "@/components/admin/form-field";

/** Same limit as the service (MAX_DAILY_BONUS in src/lib/services/daily-bonus.ts, a server module). */
const MAX_EXTRA = 1000;

export type DailyBonus = { extra: number; until: string | null; note?: string; by?: string; at?: string; text: string };
type Member = { id: string; name: string; email: string };

/** The form's problem before anything is sent (null = fine). */
export function dailyBonusFormError(extra: string, until: string, today: string): string | null {
  const count = Number(extra);
  if (!Number.isInteger(count) || count < 1 || count > MAX_EXTRA) return `Enter a whole number of extra messages from 1 to ${MAX_EXTRA.toLocaleString("en-MY")}.`;
  if (until && until < today) return "The end date cannot be in the past.";
  return null;
}

export function DailyBonusDialog({ member, onOpenChange }: { member: Member | null; onOpenChange: (open: boolean) => void }) {
  const [current, setCurrent] = useState<DailyBonus | null | undefined>(undefined);
  const [extra, setExtra] = useState("5");
  const [until, setUntil] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = malaysiaIsoDate(new Date());

  // read the member's current extra messages each time the dialog opens for someone
  useEffect(() => {
    if (!member) return;
    let isCurrent = true;
    apiJson<{ bonus: DailyBonus | null }>(`/api/admin/users/${member.id}/daily-bonus`)
      .then(({ bonus }) => {
        if (!isCurrent) return;
        setCurrent(bonus);
        setExtra(String(bonus?.extra ?? 5));
        setUntil(bonus?.until ?? "");
        setNote(bonus?.note ?? "");
      })
      .catch((failure) => { if (isCurrent) { setCurrent(null); setError(apiErrorMessage(failure, "Could not read the extra daily messages.")); } });
    return () => { isCurrent = false; };
  }, [member]);

  const close = () => {
    setCurrent(undefined);
    setError(null);
    onOpenChange(false);
  };

  async function save(remove: boolean) {
    if (!member) return;
    const problem = remove ? null : dailyBonusFormError(extra, until, today);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const url = `/api/admin/users/${member.id}/daily-bonus`;
      const result = remove
        ? await apiJson<{ bonus: DailyBonus | null }>(url, { method: "DELETE" })
        : await apiJson<{ bonus: DailyBonus | null }>(url, { method: "PUT", body: JSON.stringify({ extra: Number(extra), until: until || null, ...(note.trim() ? { note: note.trim() } : {}) }) });
      toast.success(remove ? `Extra daily messages removed for ${member.name}` : `${member.name}: ${result.bonus?.text ?? "extra daily messages saved"}`);
      close();
    } catch (failure) {
      setError(apiErrorMessage(failure, "Could not update the extra daily messages."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={member != null} onOpenChange={(open) => (open ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Extra daily AI messages</DialogTitle>
          <DialogDescription>
            {member ? `${member.name} (${member.email}) gets these on top of the daily free messages. They are told in their notifications.` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm" aria-live="polite">
            <span className="text-muted-foreground">Now: </span>
            {current === undefined ? "Loading…" : current ? current.text : "No extra messages"}
            {current?.note && <span className="block text-xs text-muted-foreground">Note: {current.note}</span>}
          </p>
          <FormErrorBanner message={error} />
          <FormField label="Extra messages a day" required hint={`1 to ${MAX_EXTRA.toLocaleString("en-MY")}`}>
            <Input type="number" inputMode="numeric" min={1} max={MAX_EXTRA} step={1} value={extra} disabled={busy} onChange={(event) => setExtra(event.target.value)} aria-label="Extra messages a day" />
          </FormField>
          <FormField label="Until (Malaysia date, included)" hint="Leave empty to keep them until you remove them.">
            <Input type="date" min={today} value={until} disabled={busy} onChange={(event) => setUntil(event.target.value)} aria-label="Until date" />
          </FormField>
          <FormField label="Note (optional)" hint="Why — kept with the change, for other admins.">
            <Input value={note} maxLength={200} disabled={busy} onChange={(event) => setNote(event.target.value)} aria-label="Note" />
          </FormField>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {current ? (
            <Button type="button" variant="outline" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => void save(true)}>Remove</Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={close}>Cancel</Button>
            <Button type="button" disabled={busy || current === undefined} onClick={() => void save(false)}>{current ? "Update" : "Give extra messages"}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
