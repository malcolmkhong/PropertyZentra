"use client";

/** Admin blog manager: "Schedule publication" dialog for a single post. */
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BlogPostRow } from "./blog-types";

export function BlogScheduleDialog({
  row,
  scheduleAt,
  onScheduleAtChange,
  onClose,
  onConfirm,
}: {
  row: BlogPostRow | null;
  scheduleAt: string;
  onScheduleAtChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={row !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-serif">Schedule publication</DialogTitle>
          <DialogDescription>
            {row ? `"${row.title}" will move to Scheduled and publish at the chosen time.` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="bp-schedule-at">Publish at (Malaysia time)</Label>
          <Input id="bp-schedule-at" type="datetime-local" value={scheduleAt} onChange={(e) => onScheduleAtChange(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onClose()}>Cancel</Button>
          <Button onClick={() => onConfirm()}>Schedule</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
