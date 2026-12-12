"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COMPARE_KEY, MAX_COMPARE } from "@/components/property/property-card";
import { useDockBottomOffset } from "@/hooks/use-dock-bottom-offset";

/** Compared listing slugs saved in localStorage (invalid or missing storage → none). */
function readComparedSlugs(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]");
    return Array.isArray(stored) ? stored.filter((slug): slug is string => typeof slug === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Floating "Compare (n/3)" bar for the discovery page.
 * PropertyCard writes slugs to localStorage directly (no shared event), so we
 * keep in sync with a light poll + storage/focus listeners.
 */
export function CompareBar() {
  const [slugs, setSlugs] = useState<string[]>([]);
  const barRef = useDockBottomOffset<HTMLDivElement>();

  const refresh = useCallback(() => {
    const next = readComparedSlugs();
    setSlugs((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);

  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    const onStorage = (event: StorageEvent) => {
      if (event.key === COMPARE_KEY) refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    const poll = setInterval(refresh, 1000);
    return () => {
      clearTimeout(initial);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      clearInterval(poll);
    };
  }, [refresh]);

  const clear = () => {
    try {
      localStorage.setItem(COMPARE_KEY, JSON.stringify([]));
    } catch {
      // ignore
    }
    setSlugs([]);
  };

  if (slugs.length === 0) return null;

  return (
    <div ref={barRef} className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-4">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full border bg-charcoal py-2 pl-4 pr-2 text-white shadow-lg sm:gap-3 sm:pl-5 sm:pr-2.5">
        <ArrowLeftRight className="h-4 w-4 shrink-0 text-bronze-light" aria-hidden />
        <span className="whitespace-nowrap text-sm font-medium">
          Compare ({slugs.length}/{MAX_COMPARE})
        </span>
        <Button
          asChild
          size="sm"
          className="h-8 rounded-full bg-bronze px-3 text-white hover:bg-bronze-dark"
        >
          <Link href="/compare">Compare now</Link>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={clear}
          className="h-8 rounded-full px-3 text-white/80 hover:bg-white/10 hover:text-white"
        >
          Clear
        </Button>
      </div>
    </div>
  );
}
