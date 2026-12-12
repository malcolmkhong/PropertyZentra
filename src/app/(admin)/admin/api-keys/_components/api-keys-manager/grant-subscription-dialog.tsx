"use client";

/** API keys manager — Grant / Extend subscription dialog. */
import { Loader2 } from "lucide-react";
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

export function GrantSubscriptionDialog({
  open,
  onOpenChange,
  grantEmail,
  onGrantEmailChange,
  grantMonths,
  onGrantMonthsChange,
  grantNote,
  onGrantNoteChange,
  grantPending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grantEmail: string;
  onGrantEmailChange: (value: string) => void;
  grantMonths: string;
  onGrantMonthsChange: (value: string) => void;
  grantNote: string;
  onGrantNoteChange: (value: string) => void;
  grantPending: boolean;
  onSubmit: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Grant / Extend subscription</DialogTitle>
          <DialogDescription>
            Grant a paid plan to an existing USER or AGENT account, or extend the current expiry
            by the given months.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grant-email">Owner email</Label>
            <Input
              id="grant-email"
              type="email"
              value={grantEmail}
              onChange={(e) => onGrantEmailChange(e.target.value)}
              placeholder="account@example.com"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grant-months">Months</Label>
            <Input
              id="grant-months"
              type="number"
              min={1}
              max={60}
              step={1}
              value={grantMonths}
              onChange={(e) => onGrantMonthsChange(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              1 to 60 months. Extending adds to the current expiry date.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="grant-note">Note (optional)</Label>
            <Input
              id="grant-note"
              value={grantNote}
              onChange={(e) => onGrantNoteChange(e.target.value)}
              placeholder="e.g. Payment received via bank transfer"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="bg-bronze text-white hover:bg-bronze-dark"
            disabled={grantPending || !grantEmail.trim()}
            onClick={onSubmit}
          >
            {grantPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Grant
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
