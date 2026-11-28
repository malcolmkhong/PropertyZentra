"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, formatRM } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Bell,
  BellOff,
  Building2,
  CheckCircle2,
  Loader2,
  MapPin,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type AlertRowData = {
  id: string;
  kind: "property" | "area";
  label: string;
  href: string;
  targetPrice: number;
  condition: string; // BELOW | ABOVE
  active: boolean;
  currentPrice: number | null;
  met: boolean | null;
  createdAt: string;
};

export function AlertRow({ id, kind, label, href, targetPrice, condition, active, currentPrice, met, createdAt }: AlertRowData) {
  const router = useRouter();
  const [on, setOn] = useState(active);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const toggleActive = async (next: boolean) => {
    setOn(next); // optimistic
    setToggling(true);
    try {
      const res = await fetch("/api/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, active: next }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setOn(!next);
        toast.error(data?.error || "Could not update the alert.");
        return;
      }
      toast.success(next ? "Alert activated" : "Alert paused", { description: label });
      router.refresh();
    } catch {
      setOn(!next);
      toast.error("Network error — please try again.");
    } finally {
      setToggling(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/alerts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || "Could not delete the alert.");
        return;
      }
      setDeleted(true);
      toast.success("Alert deleted", { description: label });
      router.refresh();
    } catch {
      toast.error("Network error — please try again.");
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div className={cn("rounded-lg border bg-card p-4 shadow-sm transition-colors sm:p-5", deleted && "hidden")}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* target + condition */}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {kind === "property" ? (
              <Building2 className="h-4 w-4 shrink-0 text-bronze" />
            ) : (
              <MapPin className="h-4 w-4 shrink-0 text-bronze" />
            )}
            <Link href={href} className="truncate text-sm font-semibold transition-colors hover:text-bronze-dark">
              {label}
            </Link>
            {met === true && (
              <Badge className="bg-bronze text-white hover:bg-bronze">
                <CheckCircle2 className="mr-1 h-3 w-3" /> Target met
              </Badge>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="bg-muted/60 font-normal text-muted-foreground">
              {condition === "BELOW" ? `Below ${formatRM(targetPrice, { compact: true })}` : `Above ${formatRM(targetPrice, { compact: true })}`}
            </Badge>
            {kind === "property" && currentPrice != null && (
              <span className="text-xs text-muted-foreground">
                Current asking {formatRM(currentPrice)}
                {met === false && condition === "BELOW" && currentPrice > targetPrice && (
                  <> — {formatRM(currentPrice - targetPrice, { compact: true })} above your target</>
                )}
              </span>
            )}
            {kind === "area" && (
              <span className="text-xs text-muted-foreground">Area-level alert — tracked against median asking prices in this area</span>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Created {formatDate(createdAt)}</p>
        </div>

        {/* controls */}
        <div className="flex items-center gap-4 lg:shrink-0">
          <div className="flex items-center gap-2.5">
            {on ? (
              <Bell className="h-4 w-4 text-bronze-dark" aria-hidden />
            ) : (
              <BellOff className="h-4 w-4 text-muted-foreground" aria-hidden />
            )}
            <Label htmlFor={`alert-${id}`} className="text-xs text-muted-foreground">
              {on ? "Active" : "Paused"}
            </Label>
            <Switch
              id={`alert-${id}`}
              checked={on}
              disabled={toggling}
              onCheckedChange={toggleActive}
              aria-label={`Toggle alert for ${label}`}
            />
          </div>

          <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete alert for ${label}`}
                className="h-11 w-11 text-destructive hover:bg-destructive/5 hover:text-destructive lg:h-9 lg:w-9"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this price alert?</AlertDialogTitle>
                <AlertDialogDescription>
                  The alert on &ldquo;{label}&rdquo; ({condition === "BELOW" ? "below" : "above"}{" "}
                  {formatRM(targetPrice)}) will be removed permanently and you will stop receiving notifications.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={(e) => {
                    e.preventDefault();
                    handleDelete();
                  }}
                  disabled={deleting}
                  className="bg-destructive text-white hover:bg-destructive/90"
                >
                  {deleting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deleting...
                    </>
                  ) : (
                    "Delete"
                  )}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </div>
  );
}
