"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * [INPUT]: depends on remove-saved-area API and Next router refresh
 * [OUTPUT]: exports RemoveSavedAreaButton for the account saved-areas page
 * [POS]: client action island of account/saved-areas; calls DELETE /api/saved-areas then refreshes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export function RemoveSavedAreaButton({ areaId, name }: { areaId: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      const res = await fetch(`/api/saved-areas?areaId=${encodeURIComponent(areaId)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("delete failed");
      toast.success(`${name} removed from saved areas`);
      router.refresh();
    } catch {
      toast.error("Could not remove this area.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" size="sm" onClick={() => void remove()} disabled={busy} aria-label={`Remove ${name} from saved areas`}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
      Remove
    </Button>
  );
}
