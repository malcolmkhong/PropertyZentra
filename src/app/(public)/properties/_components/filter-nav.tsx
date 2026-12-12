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
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === "") params.delete(key);
        else params.set(key, value);
      }
      if (!opts?.keepPage) params.delete("page");
      const queryString = params.toString();
      router.push(queryString ? `${pathname}?${queryString}` : pathname);
    },
    [values, router, pathname]
  );

  return { update };
}
