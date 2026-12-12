/**
 * New-match notifications (G13): when listings become ACTIVE, the people watching a matching search
 * hear about it in the notification bell (email later, once an email service exists).
 *
 * - Who watches: saved searches with their alert switch on (SavedSearch.alertsEnabled), owned by an
 *   active account. Other watch sources (the home-search profile, later) plug into WATCH_SOURCES.
 * - Matching: the /properties rules themselves (parsePropertyFilters + queryProperties), restricted to
 *   the newly active listings — a search matches exactly the homes the user would see on the page.
 *   Nobody is told about their own listing.
 * - Throttle: at most one notification per watch per Malaysia day. A later match on the same day
 *   updates that notification ("3 new homes match …", marked unread again) instead of adding one.
 *
 * Call notifyNewMatches(ids) after a listing turns ACTIVE (services/listings.ts; approvals of
 * copilot listings). It never throws: a failure is logged and the caller's flow goes on.
 */
import { db } from "@/lib/core/db";
import { formatRM, malaysiaIsoDate } from "@/lib/core/format";
import { parsePropertyFilters } from "@/lib/property/client/property-filters";
import { searchHref, searchParamsOf } from "@/lib/property/client/saved-search-params";
import { queryProperties } from "./property-search";

/** A search someone watches: `params` are /properties URL params. */
export type SearchWatch = { userId: string; name: string; params: Record<string, string> };

/** Listing lines shown in one notification; the count in the title covers all of them. */
const MAX_LINES = 5;

async function savedSearchWatches(): Promise<SearchWatch[]> {
  const rows = await db.savedSearch.findMany({ where: { alertsEnabled: true, user: { status: "ACTIVE" } }, select: { userId: true, name: true, query: true } });
  return rows.flatMap((row) => {
    const params = searchParamsOf(row.query);
    return params ? [{ userId: row.userId, name: row.name, params }] : [];
  });
}

/** Where watched searches come from — the home-search profile adds its source here. */
const WATCH_SOURCES: (() => Promise<SearchWatch[]>)[] = [savedSearchWatches];

type NewListing = { id: string; slug: string; title: string; price: number; listingType: string; agentId: string | null };

const lineOf = (l: NewListing) => `• ${l.title} — ${formatRM(l.price)}${l.listingType === "RENT" ? " / month" : ""}`;
const titleOf = (count: number, name: string) => (count === 1 ? `New home matches "${name}"` : `${count} new homes match "${name}"`).slice(0, 180);
const COUNT_IN_TITLE = /^(\d+) new homes match /;

/** The listings among `listings` that the watch's search shows (same rules as the results page). */
async function matchesOf(watch: SearchWatch, listings: NewListing[]): Promise<NewListing[]> {
  const candidates = listings.filter((l) => l.agentId !== watch.userId);
  if (candidates.length === 0) return [];
  const filters = { ...parsePropertyFilters(watch.params), slugs: candidates.map((l) => l.slug), status: undefined, page: 1, pageSize: 60 };
  const { items } = await queryProperties(filters);
  const found = new Set(items.map((item) => item.id));
  return candidates.filter((l) => found.has(l.id));
}

function bodyOf(lines: string[], count: number): string {
  const shown = lines.slice(0, MAX_LINES);
  return [...shown, ...(count > shown.length ? [`…and ${count - shown.length} more`] : [])].join("\n").slice(0, 500);
}

/** One notification per watch per Malaysia day: create it, or fold the new homes into today's. */
async function notifyWatch(watch: SearchWatch, matches: NewListing[]): Promise<"created" | "updated" | "unchanged"> {
  const link = searchHref(watch.params);
  const dayStart = new Date(`${malaysiaIsoDate(new Date())}T00:00:00+08:00`);
  const today = await db.notification.findFirst({
    where: { userId: watch.userId, type: "LISTING", link, createdAt: { gte: dayStart }, title: { endsWith: `"${watch.name}"` } },
    orderBy: { createdAt: "desc" },
  });
  if (!today) {
    await db.notification.create({
      data: { userId: watch.userId, type: "LISTING", title: titleOf(matches.length, watch.name), body: bodyOf(matches.map(lineOf), matches.length), link },
    });
    return "created";
  }
  const shown = (today.body ?? "").split("\n").filter((line) => line.startsWith("• "));
  const added = matches.map(lineOf).filter((line) => !shown.includes(line));
  if (added.length === 0) return "unchanged";
  const count = Number(today.title.match(COUNT_IN_TITLE)?.[1] ?? 1) + added.length;
  await db.notification.update({
    where: { id: today.id },
    data: { title: titleOf(count, watch.name), body: bodyOf([...shown, ...added], count), read: false, readAt: null },
  });
  return "updated";
}

/**
 * Tell the watchers of matching searches about listings that just became ACTIVE.
 * Returns what happened (for logs and tests); never throws.
 */
export async function notifyNewMatches(propertyIds: string[]): Promise<{ notified: number; updated: number }> {
  const outcome = { notified: 0, updated: 0 };
  try {
    const ids = [...new Set(propertyIds)].filter(Boolean);
    if (ids.length === 0) return outcome;
    const listings = await db.property.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true, slug: true, title: true, price: true, listingType: true, agentId: true } });
    if (listings.length === 0) return outcome;
    const watches = (await Promise.all(WATCH_SOURCES.map((source) => source()))).flat();
    for (const watch of watches) {
      const matches = await matchesOf(watch, listings);
      if (matches.length === 0) continue;
      const result = await notifyWatch(watch, matches);
      if (result === "created") outcome.notified++;
      else if (result === "updated") outcome.updated++;
    }
  } catch (e) {
    await db.systemLog.create({ data: { level: "ERROR", source: "api", action: "search_match_notify", message: `New-match notifications failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500) } }).catch(() => {});
  }
  return outcome;
}
