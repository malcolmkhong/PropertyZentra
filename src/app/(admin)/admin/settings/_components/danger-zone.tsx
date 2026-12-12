"use client";

/** Settings → Danger zone: remove demo data (backup first, typed confirmation) and the seed reset note. */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Loader2, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { formatDateTime } from "@/lib/core/format";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { DEMO_REMOVAL_CONFIRMATION } from "@/lib/services/demo-data-manifest";

type DemoDataSummary = {
  present: boolean;
  recordedAt: string | null;
  counts: { model: string; label: string; count: number }[];
  total: number;
};

/** Remove demo data: shows what is left, asks for a typed confirmation, backs up, then deletes. */
function RemoveDemoDataCard() {
  const [summary, setSummary] = useState<DemoDataSummary | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [summaryFailed, setSummaryFailed] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await apiJson<DemoDataSummary>("/api/admin/demo-data", { cache: "no-store" }));
      setSummaryFailed(false);
    } catch {
      setSummaryFailed(true); // the button stays disabled without a summary
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  async function removeDemoData() {
    setRemoving(true);
    try {
      const data = await apiJson<{ backupPath?: string }>(
        "/api/admin/demo-data",
        { method: "POST", body: JSON.stringify({ confirm: confirmText.trim() }) },
        "Failed to remove demo data",
      );
      toast.success("Demo data removed", { description: `A backup was saved first: ${data.backupPath ?? "db/backups"}` });
      setDialogOpen(false);
      setConfirmText("");
      await loadSummary();
    } catch (e) {
      toast.error(errorMessage(e, "Failed to remove demo data"));
    } finally {
      setRemoving(false);
    }
  }

  const hasDemoData = summary?.present ?? false;

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-medium">Remove demo data</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {summaryFailed
            ? "Could not check for demo data — reload the page to try again."
            : !summary
            ? "Checking for demo data…"
            : hasDemoData
            ? `${summary!.total} demo record(s) are still on the platform — sample listings, projects, content, market samples and demo accounts. Your admin login, settings, AI setup, areas and banks are kept.`
            : "No demo data left — everything on the platform is your own."}
        </p>
        {hasDemoData && summary!.recordedAt && (
          <p className="mt-0.5 text-[11px] text-muted-foreground">Demo data recorded {formatDateTime(summary!.recordedAt)}</p>
        )}
      </div>
      <AlertDialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setConfirmText(""); }}>
        <AlertDialogTrigger asChild>
          <Button variant="outline" disabled={!hasDemoData} className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive">
            <Trash2 className="h-4 w-4" /> Remove demo data
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">Remove all demo data?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>A database backup is saved first. Then these demo records are deleted:</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {summary?.counts.map((entry) => (
                    <li key={entry.model}>{entry.count} {entry.label.toLowerCase()}</li>
                  ))}
                </ul>
                <p>Kept: your admin login, settings, AI provider and copilots, workflows, sources, areas, banks and loan products, and everything you added yourself.</p>
                <p>Type <span className="font-mono font-semibold text-foreground">{DEMO_REMOVAL_CONFIRMATION}</span> to confirm.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={DEMO_REMOVAL_CONFIRMATION} aria-label="Confirmation text" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <Button
              disabled={removing || confirmText.trim() !== DEMO_REMOVAL_CONFIRMATION}
              onClick={() => void removeDemoData()}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Remove demo data
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Reset to the seeded demo dataset — server terminal only, explained here. */
function ResetDemoDataNote() {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive">
          <RotateCcw className="h-4 w-4" /> Reset demo data
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-serif">Reset demo data?</AlertDialogTitle>
          <AlertDialogDescription>
            Re-running the seed deletes all users, listings, content, agents, settings and logs, then restores the original demo dataset. This operation must be executed by an operator from the server terminal — it cannot be triggered from the browser.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Close</AlertDialogCancel>
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0}>
                <AlertDialogAction disabled className="bg-destructive text-white hover:bg-destructive/90">
                  Run seed
                </AlertDialogAction>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              Run `bun prisma/seed.ts --yes` from the server terminal
            </TooltipContent>
          </Tooltip>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DangerZone() {
  return (
    <section id="settings-danger" className="scroll-mt-24">
      <Collapsible>
        <div className="overflow-hidden rounded-lg border border-destructive/40 bg-card shadow-sm">
          <CollapsibleTrigger asChild>
            <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-destructive/5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-destructive/10">
                <TriangleAlert className="h-4 w-4 text-destructive" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-serif text-sm font-semibold text-destructive">Danger zone</span>
                <span className="block truncate text-xs text-muted-foreground">Remove demo data, or reset the platform to its seeded demo dataset</span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform [[data-state=open]>&]:rotate-180" />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="flex flex-col gap-4 border-t px-4 py-4">
              <RemoveDemoDataCard />
              <div className="border-t pt-4">
                <ResetDemoDataNote />
              </div>
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>
    </section>
  );
}
