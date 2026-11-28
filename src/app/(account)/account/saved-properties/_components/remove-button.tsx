"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Client island that wraps a server-rendered saved-property card.
 * On remove: dims the card optimistically, fires DELETE, unmounts on success.
 */
export function RemoveSavedPropertyButton({
  propertyId,
  title,
  children,
}: {
  propertyId: string;
  title: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [removed, setRemoved] = useState(false);

  const handleRemove = async () => {
    if (pending) return;
    setPending(true); // optimistic feedback — card dims immediately
    try {
      const res = await fetch(`/api/saved-properties?propertyId=${encodeURIComponent(propertyId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setPending(false);
        toast.error(data?.error || "Could not remove this property.");
        return;
      }
      setRemoved(true);
      toast.success("Removed from saved properties", { description: title });
      router.refresh();
    } catch {
      setPending(false);
      toast.error("Network error — please try again.");
    }
  };

  return (
    <div
      className={cn(
        "relative h-full",
        pending && "pointer-events-none opacity-50 transition-opacity duration-200",
        removed && "hidden"
      )}
    >
      {children}
      <button
        type="button"
        onClick={handleRemove}
        disabled={pending}
        aria-label={`Remove ${title} from saved properties`}
        title="Remove from saved"
        className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Trash2 className="h-4 w-4 text-foreground/70" />
      </button>
    </div>
  );
}
