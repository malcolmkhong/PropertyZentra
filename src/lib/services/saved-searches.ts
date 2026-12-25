/**
 * Saving a /properties search ("Save this search" on the results page; POST /api/saved-searches).
 * The query is stored in the shared stored form (src/lib/property/client/saved-search-params.ts) so duplicates are
 * found whatever order or format the params came in, and the new-match notifications re-run it with
 * the results page's own rules.
 *
 * Rules: at least one filter; a name of 2-80 characters, or a suggested one ("Condos in Cheras under
 * RM 500k") when none is given; email alerts on unless alertsEnabled is false; no second saved
 * search with the same filters for the same user (409 DUPLICATE_SEARCH); at most MAX_SAVED_SEARCHES
 * per user (409 SEARCH_LIMIT).
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";
import { sameSearchKey, savedSearchParams, suggestSearchName } from "@/lib/property/client/saved-search-params";

export const MAX_SAVED_SEARCHES = 20;
const QUERY_MAX_CHARS = 2000;

/** A refused save; `code` lets the button react (DUPLICATE_SEARCH, SEARCH_LIMIT). */
export class SavedSearchError extends ServiceError {
  constructor(message: string, status = 400, code?: "DUPLICATE_SEARCH" | "SEARCH_LIMIT", readonly existing?: { id: string; name: string }) {
    super(message, status, { component: "domain:alerts", ...(code ? { code } : {}) });
  }
}

/** The query as sent: a JSON text (the saved-searches page format) or the params object itself. */
function queryObject(raw: unknown): Record<string, unknown> {
  let value = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) throw new SavedSearchError("A search query is required.");
    try {
      value = JSON.parse(raw);
    } catch {
      throw new SavedSearchError("The search query must be valid JSON.");
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new SavedSearchError("The search query must be a JSON object of search params.");
  return value as Record<string, unknown>;
}

/** body: { name?, query (JSON text or object of /properties params), alertsEnabled? (default true) } */
export async function createSavedSearch(userId: string, body: Record<string, unknown>) {
  const params = savedSearchParams(queryObject(body.query));
  if (Object.keys(params).length === 0) throw new SavedSearchError("Pick at least one filter before saving this search.");
  const query = JSON.stringify(params);
  if (query.length > QUERY_MAX_CHARS) throw new SavedSearchError("The search query is too large.");
  if (body.alertsEnabled !== undefined && typeof body.alertsEnabled !== "boolean") throw new SavedSearchError("alertsEnabled must be true or false.");
  const alertsEnabled = body.alertsEnabled !== false;

  let name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    const area = typeof params.area === "string" ? await db.area.findUnique({ where: { slug: params.area }, select: { name: true } }) : null;
    name = suggestSearchName(params, { areaName: area?.name });
  }
  if (name.length < 2 || name.length > 80) throw new SavedSearchError("Give the search a name (2-80 characters).");

  const mine = await db.savedSearch.findMany({ where: { userId }, select: { id: true, name: true, query: true } });
  const key = sameSearchKey(params);
  const twin = mine.find((row) => {
    try {
      return sameSearchKey(queryObject(row.query)) === key;
    } catch {
      return false;
    }
  });
  if (twin) throw new SavedSearchError(`You already saved this search as "${twin.name}".`, 409, "DUPLICATE_SEARCH", { id: twin.id, name: twin.name });
  if (mine.length >= MAX_SAVED_SEARCHES) throw new SavedSearchError(`You can keep up to ${MAX_SAVED_SEARCHES} saved searches — delete one in My account → Saved searches first.`, 409, "SEARCH_LIMIT");

  return db.savedSearch.create({ data: { userId, name, query, alertsEnabled } });
}
