/** Translucent spinner laid over a `relative` table container while a page of rows reloads. */
import { Loader2 } from "lucide-react";

/** Renders the overlay only while `loading` is true. */
export function TableLoadingOverlay({ loading }: { loading: boolean }) {
  if (!loading) return null;
  return (
    <div className="absolute inset-0 z-10 flex items-start justify-center bg-background/60 pt-16">
      <Loader2 className="h-5 w-5 animate-spin text-bronze" />
    </div>
  );
}
