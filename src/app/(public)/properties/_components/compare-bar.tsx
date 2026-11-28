"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export const COMPARE_KEY = "rumahiq:compare";

function readCompare(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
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

  const refresh = useCallback(() => {
    const next = readCompare();
    setSlugs((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);

  useEffect(() => {
    const initial = setTimeout(refresh, 0);
    const onStorage = (e: StorageEvent) => {
      if (e.key === COMPARE_KEY) refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    const t = setInterval(refresh, 1000);
    return () => {
      clearTimeout(initial);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      clearInterval(t);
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
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-4">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full border bg-charcoal py-2 pl-4 pr-2 text-white shadow-lg sm:gap-3 sm:pl-5 sm:pr-2.5">
        <ArrowLeftRight className="h-4 w-4 shrink-0 text-bronze-light" aria-hidden />
        <span className="whitespace-nowrap text-sm font-medium">
          Compare ({slugs.length}/3)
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
