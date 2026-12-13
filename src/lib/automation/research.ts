/**
 * Research sources for the copilots: the registered Research Sources decide
 * where copilots may look (domain allowlist, RSS/Atom feeds) and are health
 * checked here. Live web search goes through the AI provider when it supports
 * it and Network access is on; otherwise the source feeds are used.
 */
import { db } from "@/lib/core/db";
import { readAiConfig } from "@/lib/ai/runtime";
import type { AiCompletionUsage } from "@/lib/ai/runtime";
import { ZERO_USAGE, llmJson, type AgentAi } from "@/lib/automation/llm";
import { errorMessage } from "@/lib/core/api-client";

/**
 * Domain allowlist derived from the Research Sources registry (Q-fix: sources
 * were previously decorative — the engine now actually consults them).
 * Only ACTIVE, non-RESTRICTED, automated (non-MANUAL) sources constrain search;
 * RESTRICTED portals (iProperty / PropertyGuru) are never crawled.
 */
export async function allowedSourceDomains(): Promise<string[]> {
  try {
    const sources = await db.researchSource.findMany({
      where: { status: "ACTIVE", accessLevel: { not: "RESTRICTED" }, method: { not: "MANUAL" } },
      select: { url: true },
    });
    return sources
      .map((s) => {
        try {
          return new URL(s.url).hostname.replace(/^www\./, "").toLowerCase();
        } catch {
          return "";
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function matchesAllowedDomain(url: string, domains: string[]): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return domains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export type SearchResult = { url: string; name: string; snippet: string; host_name?: string; date?: string };

type ResearchOutcome = {
  results: SearchResult[];
  /** human-readable description of how the results were collected (run log) */
  via: string;
  /** set when the provider search failed and the source feeds were used instead */
  warning: string | null;
  usage: AiCompletionUsage;
  costUsd: number | null;
};

const RESEARCH_SETUP_HINT =
  "Turn on Network access for a provider that supports web search (OpenRouter or Anthropic) in Admin → Settings → AI provider, or add a Feed URL to an active source in Admin → Sources.";

/** Words too generic to rank feed items by */
const QUERY_STOPWORDS = new Set(["malaysia", "malaysian", "latest", "news", "current", "release", "weekly", "announcement"]);

function decodeXmlText(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function xmlTag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return match ? decodeXmlText(match[1]) : "";
}

/** Parse RSS <item> and Atom <entry> blocks into search results. */
function parseFeed(xml: string): SearchResult[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>|<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  const out: SearchResult[] = [];
  for (const b of blocks) {
    const url = xmlTag(b, "link") || (b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "");
    const name = xmlTag(b, "title");
    if (!url.startsWith("http") || !name) continue;
    const rawDate = xmlTag(b, "pubDate") || xmlTag(b, "published") || xmlTag(b, "updated");
    const parsed = rawDate ? new Date(rawDate) : null;
    let host = "";
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* ignore */ }
    out.push({
      url,
      name: name.slice(0, 200),
      snippet: (xmlTag(b, "description") || xmlTag(b, "summary") || xmlTag(b, "content")).slice(0, 300),
      host_name: host,
      date: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : undefined,
    });
  }
  return out;
}

/**
 * Collect items from the RSS/Atom feeds of the registered sources (ACTIVE,
 * non-RESTRICTED, automated, with a Feed URL) and rank them by how many query
 * words they contain. No AI call — works with every provider.
 */
async function searchSourceFeeds(query: string, num: number): Promise<{ results: SearchResult[]; feeds: number; failed: string[] }> {
  const sources = await db.researchSource.findMany({
    where: { status: "ACTIVE", accessLevel: { not: "RESTRICTED" }, method: { not: "MANUAL" }, feedUrl: { not: null } },
    select: { name: true, feedUrl: true },
  });
  const withFeed = sources.filter((s) => (s.feedUrl ?? "").trim() !== "");
  if (withFeed.length === 0) {
    throw new Error(`No research results: web search is not available for the current AI provider and no active source has a Feed URL. ${RESEARCH_SETUP_HINT}`);
  }
  const failed: string[] = [];
  const items = (
    await Promise.all(
      withFeed.map(async (s) => {
        try {
          const controller = new AbortController();
          const abortTimer = setTimeout(() => controller.abort(), 10_000);
          const res = await fetch(s.feedUrl!.trim(), { redirect: "follow", signal: controller.signal, headers: { "User-Agent": "PropertyZentra-Research/1.0 (compliance check)" } });
          clearTimeout(abortTimer);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return parseFeed(await res.text());
        } catch {
          failed.push(s.name);
          return [];
        }
      }),
    )
  ).flat();

  const words = [...new Set(query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !QUERY_STOPWORDS.has(w)))];
  const scored = items
    .map((r) => {
      const hay = `${r.name} ${r.snippet}`.toLowerCase();
      return { r, score: words.filter((w) => hay.includes(w)).length };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (b.r.date ?? "").localeCompare(a.r.date ?? ""));
  const seen = new Set<string>();
  const results: SearchResult[] = [];
  for (const { r } of scored) {
    if (seen.has(r.url)) continue;
    seen.add(r.url);
    results.push(r);
    if (results.length >= num) break;
  }
  return { results, feeds: withFeed.length, failed };
}

/**
 * Research for the copilots: the configured AI provider's live web search
 * when it supports it and Network access is on; otherwise (or if that fails)
 * the feeds of the registered Research Sources.
 */
export async function research(query: string, num: number, ai: AgentAi): Promise<ResearchOutcome> {
  const aiConfig = await readAiConfig();
  let warning: string | null = null;
  if (aiConfig.network) {
    try {
      const out = await llmJson<{ results?: SearchResult[] }>(
        `You are the web research assistant of PropertyZentra, a Malaysian property platform. Search the live web for the user's query and return only real pages you actually found. Respond with JSON only: {"results": [{"url": string, "name": string (page title), "snippet": string (<=300 chars, factual), "host_name": string, "date": string (YYYY-MM-DD, or "" if unknown)}]} with at most ${num} items. Never invent URLs or content.`,
        JSON.stringify({ query, maxResults: num }),
        `agent:${ai.agentKey}:search`,
        ai,
        true,
      );
      const results = (Array.isArray(out.results) ? out.results : [])
        .filter((r) => r && typeof r.url === "string" && r.url.startsWith("http") && typeof r.name === "string" && r.name)
        .map((r) => ({ ...r, snippet: typeof r.snippet === "string" ? r.snippet : "" }))
        .slice(0, num);
      if (results.length > 0) {
        return { results, via: `${aiConfig.preset.vendor} web search`, warning: null, usage: out.usage, costUsd: out.costUsd };
      }
      warning = `${aiConfig.preset.vendor} web search returned no results — using source feeds instead`;
    } catch (e) {
      warning = `${aiConfig.preset.vendor} web search failed (${errorMessage(e, "unknown error")}) — using source feeds instead`;
    }
  }
  const feed = await searchSourceFeeds(query, num);
  if (feed.failed.length > 0) {
    const failedNote = `Feed unreachable: ${feed.failed.join(", ")}`;
    warning = warning ? `${warning}. ${failedNote}` : failedNote;
  }
  return { results: feed.results, via: `feeds of ${feed.feeds} registered source(s)`, warning, usage: ZERO_USAGE, costUsd: null };
}

/** Bump per-source collection stats for sources actually consulted. */
export async function creditSourceUsage(urls: string[]): Promise<void> {
  const touched = new Set<string>();
  for (const raw of urls) {
    try {
      const host = new URL(raw).hostname.replace(/^www\./, "").toLowerCase();
      touched.add(host);
    } catch { /* ignore */ }
  }
  if (touched.size === 0) return;
  const sources = await db.researchSource.findMany({ select: { name: true, url: true } });
  for (const s of sources) {
    try {
      const host = new URL(s.url).hostname.replace(/^www\./, "").toLowerCase();
      if (touched.has(host)) {
        await db.researchSource.update({ where: { name: s.name }, data: { recordsCollected: { increment: 1 }, lastSyncAt: new Date() } });
      }
    } catch { /* ignore */ }
  }
}

/** Reachability probe used by the monitoring copilot and the manual source check. */
export async function checkSourceUrl(url: string, timeoutMs = 8000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: controller.signal, headers: { "User-Agent": "PropertyZentra-Research/1.0 (compliance check)" } });
    clearTimeout(abortTimer);
    return res.ok || (res.status >= 300 && res.status < 400) || res.status === 403 || res.status === 401 || res.status === 429;
  } catch {
    return false;
  }
}

export async function runOneSourceCheck(name: string): Promise<{ reachable: boolean; status: string }> {
  const source = await db.researchSource.findUnique({ where: { name } });
  if (!source) throw new Error("Source not found");
  const reachable = await checkSourceUrl(source.url);
  const status = reachable ? "ACTIVE" : "INACTIVE";
  await db.researchSource.update({
    where: { name },
    data: { lastCheckedAt: new Date(), ...(reachable ? { lastSyncAt: new Date() } : {}), status },
  });
  await db.systemLog.create({
    data: {
      level: reachable ? "INFO" : "WARN",
      source: "monitoring",
      action: "source_check",
      message: `Source check: ${name} — ${reachable ? "reachable" : "unreachable"} (${source.url})`,
    },
  });
  return { reachable, status };
}
