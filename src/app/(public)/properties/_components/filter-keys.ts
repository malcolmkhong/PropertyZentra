import { SEARCH_FILTER_KEYS } from "@/lib/property/client/saved-search-params";

/** URL params of the discovery page that count as user filters (sort, view, page and pageSize are not filters). */
export const FILTER_KEYS = SEARCH_FILTER_KEYS;

/** `useFilterNav().update` patch that removes every filter param. */
export function clearFiltersPatch(): Record<string, null> {
  return Object.fromEntries(FILTER_KEYS.map((key) => [key, null]));
}
