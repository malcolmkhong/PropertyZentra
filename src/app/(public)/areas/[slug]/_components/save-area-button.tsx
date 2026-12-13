"use client";

import { useState } from "react";
import { useSession } from "@/lib/auth/client/use-session";
import { toast } from "sonner";
import { Heart, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/core/utils";

/**
 * Save/unsave an area via the /api/saved-areas endpoints (owned by another module).
 * POST {areaId} — 409 means already saved. DELETE ?areaId= removes it.
 */
export function SaveAreaButton({ areaId, className }: { areaId: string; className?: string }) {
  const { data: session } = useSession();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (!session?.user) {
      toast.error("Sign in to save areas", {
        description: "Create a free account to save areas and get price alerts.",
      });
      return;
    }
    setBusy(true);
    try {
      if (!saved) {
        const res = await fetch("/api/saved-areas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ areaId }),
        });
        if (res.status === 409) {
          setSaved(true);
          toast.info("This area is already in your saved list");
        } else if (res.status === 401) {
          toast.error("Sign in to save areas");
        } else if (!res.ok) {
          throw new Error("Request failed");
        } else {
          setSaved(true);
          toast.success("Area saved", { description: "Find it under Account > Saved areas." });
        }
      } else {
        const res = await fetch(`/api/saved-areas?areaId=${encodeURIComponent(areaId)}`, { method: "DELETE" });
        if (!res.ok) throw new Error("Request failed");
        setSaved(false);
        toast.success("Area removed from your saved list");
      }
    } catch {
      toast.error("Could not update saved areas");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      className={cn(
        "h-11 gap-2 border border-white/40 bg-white/90 text-foreground shadow-sm backdrop-blur hover:bg-white",
        className
      )}
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : (
        <Heart className={cn("h-4 w-4", saved && "fill-bronze text-bronze")} aria-hidden />
      )}
      {saved ? "Saved" : "Save area"}
    </Button>
  );
}
