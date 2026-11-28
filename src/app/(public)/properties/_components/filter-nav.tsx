"use client";

import { useRouter, usePathname } from "next/navigation";
import { useCallback } from "react";

export type FilterValues = Record<string, string | undefined>;

/**
 * URL-driven filter navigation for the discovery page.
 * `patch` values of null/"" remove the key; every change resets `page`
 * unless keepPage is set. Keeps all other params (sort, view, pageSize...).
 */
export function useFilterNav(values: FilterValues) {
  const router = useRouter();
  const pathname = usePathname();

  const update = useCallback(
    (patch: Record<string, string | null>, opts?: { keepPage?: boolean }) => {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(values)) if (v) qs.set(k, v);
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") qs.delete(k);
        else qs.set(k, v);
      }
      if (!opts?.keepPage) qs.delete("page");
      const s = qs.toString();
      router.push(s ? `${pathname}?${s}` : pathname);
    },
    [values, router, pathname]
  );

  return { update };
}
