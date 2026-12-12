"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, formatRM } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  Bell,
  BellOff,
  Building2,
  CheckCircle2,
  MapPin,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/core/utils";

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
  const [isActive, setIsActive] = useState(active);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const toggleActive = async (next: boolean) => {
    setIsActive(next); // optimistic
    setToggling(true);
    try {
      await apiJson("/api/alerts", { method: "PATCH", body: JSON.stringify({ id, active: next }) }, "Could not update the alert.");
      toast.success(next ? "Alert activated" : "Alert paused", { description: label });
      router.refresh();
    } catch (error) {
      setIsActive(!next);
      toast.error(apiErrorMessage(error, "Network error — please try again."));
    } finally {
      setToggling(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await apiJson(`/api/alerts?id=${encodeURIComponent(id)}`, { method: "DELETE" }, "Could not delete the alert.");
      setDeleted(true);
      toast.success("Alert deleted", { description: label });
      router.refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Network error — please try again."));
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
            {isActive ? (
              <Bell className="h-4 w-4 text-bronze-dark" aria-hidden />
            ) : (
              <BellOff className="h-4 w-4 text-muted-foreground" aria-hidden />
            )}
            <Label htmlFor={`alert-${id}`} className="text-xs text-muted-foreground">
              {isActive ? "Active" : "Paused"}
            </Label>
            <Switch
              id={`alert-${id}`}
              checked={isActive}
              disabled={toggling}
              onCheckedChange={toggleActive}
              aria-label={`Toggle alert for ${label}`}
            />
          </div>

          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            trigger={
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete alert for ${label}`}
                className="h-11 w-11 text-destructive hover:bg-destructive/5 hover:text-destructive lg:h-9 lg:w-9"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            }
            title="Delete this price alert?"
            description={
              <>
                The alert on &ldquo;{label}&rdquo; ({condition === "BELOW" ? "below" : "above"}{" "}
                {formatRM(targetPrice)}) will be removed permanently and you will stop receiving notifications.
              </>
            }
            pending={deleting}
            pendingLabel="Deleting..."
            onConfirm={handleDelete}
          />
        </div>
      </div>
    </div>
  );
}
