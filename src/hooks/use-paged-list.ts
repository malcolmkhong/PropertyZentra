"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER } from "@/lib/core/format";

type PagedResponse<TRaw> = { items: TRaw[]; total: number; page: number };

/** Query string of the non-empty, non-`ALL_FILTER` filter values. */
function filterSearch(filters: Record<string, string>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && value !== ALL_FILTER) params.set(key, value);
  }
  return params.toString();
}

/**
 * Server-paginated admin list (`GET endpoint?page&pageSize&…filters` → `{ items, total, page }`).
 * Starts from the server-rendered page and reloads page 1 whenever `filters` change (not on mount).
 * `mapItem` must be a stable (module-level) function.
 */
export function usePagedList<TItem, TRaw = TItem>({
  endpoint,
  pageSize,
  filters,
  initialItems,
  initialTotal,
  mapItem,
  loadError,
}: {
  endpoint: string;
  pageSize: number;
  /** Filter params; empty strings and `ALL_FILTER` are left out of the request. */
  filters: Record<string, string>;
  initialItems: TItem[];
  initialTotal: number;
  mapItem?: (raw: TRaw) => TItem;
  /** Toast text when loading fails without a server message, e.g. "Failed to load areas". */
  loadError: string;
}) {
  const [items, setItems] = useState<TItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const search = filterSearch(filters);

  const fetchPage = useCallback(
    async (pageNumber: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(pageNumber), pageSize: String(pageSize) });
        for (const [key, value] of new URLSearchParams(search)) params.set(key, value);
        const result = await apiJson<PagedResponse<TRaw>>(`${endpoint}?${params.toString()}`, undefined, loadError);
        setItems(mapItem ? result.items.map(mapItem) : (result.items as unknown as TItem[]));
        setTotal(result.total);
        setPage(result.page);
      } catch (error) {
        toast.error(errorMessage(error, loadError));
      } finally {
        setLoading(false);
      }
    },
    [endpoint, pageSize, search, mapItem, loadError]
  );

  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    void fetchPage(1);
  }, [fetchPage]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return { items, setItems, total, page, totalPages, loading, fetchPage };
}
