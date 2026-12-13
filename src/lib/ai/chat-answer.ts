/**
 * Finishing touches on the final answer text, after the honesty checks (pure functions):
 *
 * - Site links stay on the site (Q11/N11): an absolute link to the platform's own site
 *   ("https://propertyzentra.com/property/x", the configured NEXT_PUBLIC_APP_URL) becomes the relative path
 *   ("/property/x"), so it opens where the user is (test server, preview, production).
 * - Listings the answer is about (Q12): the slugs of the found listings the answer names (title or
 *   /property/<slug> link). The dock shows the featured listing card and listing photos only for
 *   these — a count or total ("There are 54 active listings") names none and gets no card.
 */
import type { ChatToolRecord } from "@/lib/ai/chat-engine";

/** Hosts of the platform itself: the configured public URL and any domain named after the site ("propertyzentra.com", "www.propertyzentra.my"). */
function isOwnHost(host: string, siteName: string, appUrl: string | undefined): boolean {
  const bare = host.toLowerCase().replace(/^www\./, "");
  const configured = appUrl ? safeHost(appUrl) : null;
  if (configured && bare === configured.replace(/^www\./, "")) return true;
  const siteSlug = siteName.toLowerCase().replace(/[^a-z0-9]/g, "");
  return siteSlug.length >= 3 && new RegExp(`^${siteSlug}\\.[a-z.]{2,12}$`).test(bare);
}

function safeHost(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

/** Absolute links to the platform's own site → relative paths (markdown links and bare URLs). */
export function relativeSiteLinks(text: string, siteName: string, appUrl = process.env.NEXT_PUBLIC_APP_URL): string {
  return text.replace(/https?:\/\/([a-z0-9.-]+(?::\d+)?)(\/[^\s)\]>"']*)?/gi, (url, host: string, path: string | undefined) =>
    isOwnHost(host, siteName, appUrl) ? path || "/" : url,
  );
}

/**
 * A database record id as the tools print it — cuid "cmx2s24wm00sarjhai8d2hcz0" or cuid2
 * "cmxcsmhjh001ykwx8foyn0eui": 20–32 lower-case letters and digits (with a digit), outside a link
 * path or query ("/x/<id>", "?id=<id>") and not part of a slug or key ("a-b", "riq_live_…").
 */
const RECORD_ID = String.raw`(?<![\w/=.#-])\x60?(?=[a-z0-9]*\d)[a-z][a-z0-9]{19,31}\x60?(?![\w/-])`;
const ID_ONLY_LINE = new RegExp(String.raw`^[ \t]*(?:[-*•][ \t]*)?(?:\*\*)?[^\n:：]{0,40}?(?:\*\*)?[:：][ \t]*(?:\*\*)?${RECORD_ID}(?:\*\*)?[ \t.]*(?:\r?\n|$)`, "gm");
const ID_IN_PARENS = new RegExp(String.raw`[ \t]*[(（][^()（）\n]*?${RECORD_ID}[^()（）\n]*?[)）]`, "g");
const LABELLED_ID = new RegExp(String.raw`[ \t]*(?:[,;·—][ \t]*)?\b(?:approval id|request id|record id|id|ID|Id)\b[:：]?[ \t]*${RECORD_ID}`, "g");
const BARE_ID = new RegExp(String.raw`[ \t]*${RECORD_ID}`, "g");
/** A group the model put in front of a public page's name: "Site → Home loan rates" (NEW4). */
const PUBLIC_PAGE_GROUP = /\b(?:Site|Public site|Public pages|Website)[ \t]*→[ \t]*/gi;

/**
 * Internal details out of the answer (NEW3/NEW4): record ids — "ID: `cmx…`" lines, "(request `psu…`)",
 * "· id cmx…" — whatever the reply language, and the internal group of public pages ("Site → Home loan
 * rates" → "Home loan rates"). Ids stay on the tool records for follow-up steps; the user never needs them.
 */
export function withoutInternalDetails(text: string): string {
  return text
    .replace(ID_ONLY_LINE, "")
    .replace(ID_IN_PARENS, "")
    .replace(LABELLED_ID, "")
    .replace(BARE_ID, "")
    .replace(PUBLIC_PAGE_GROUP, "")
    .replace(/(\S)[ \t]+([,.;:，。])(?=\s|$)/g, "$1$2")
    .replace(/(\S)[ \t]{2,}(?=\S)/g, "$1 ");
}

type ListingCard = { slug?: unknown; title?: unknown };

/** Slugs of the listings found this turn that the answer names (by title or /property/<slug> link), in answer order. */
export function mentionedListings(text: string, tools: ChatToolRecord[]): string[] {
  const lower = text.toLowerCase();
  const cards = tools.flatMap((record) => {
    const output = record.output as { kind?: unknown; items?: unknown } | undefined;
    return output?.kind === "property_cards" && Array.isArray(output.items) ? (output.items as ListingCard[]) : [];
  });
  const found = new Map<string, number>();
  for (const card of cards) {
    if (typeof card.slug !== "string" || found.has(card.slug)) continue;
    const byLink = lower.indexOf(`/property/${card.slug.toLowerCase()}`);
    const byTitle = typeof card.title === "string" && card.title.trim().length >= 4 ? lower.indexOf(card.title.trim().toLowerCase()) : -1;
    const at = [byLink, byTitle].filter((index) => index >= 0);
    if (at.length > 0) found.set(card.slug, Math.min(...at));
  }
  return [...found.entries()].sort((a, b) => a[1] - b[1]).map(([slug]) => slug);
}
