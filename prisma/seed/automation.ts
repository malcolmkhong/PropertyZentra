/** Seeds AI agents, research sources, workflows, approval queue items and system logs. */
import type { User } from "@prisma/client";
import { db, daysAgo } from "./helpers";

export async function seedAiAgents() {
  // ================= AI AGENTS =================
  const agentDefs = [
    { key: "orchestrator", name: "Orchestrator", type: "ORCHESTRATION", desc: "Assigns tasks to specialised agents, manages execution order, retries and approval routing." },
    { key: "property_data", name: "Property Data Agent", type: "RESEARCH", desc: "Collects and normalises property listing data from permitted sources. Portal crawling requires licensed feeds." },
    { key: "news_research", name: "News Research Agent", type: "RESEARCH", desc: "Monitors Malaysian property news via web search and drafts attributed summary entries for review." },
    { key: "market_research", name: "Market Research Agent", type: "RESEARCH", desc: "Analyses transaction and market statistics; drafts market statistic updates and banking rate checks." },
    { key: "blog_writer", name: "Blog Writer Agent", type: "CONTENT", desc: "Researches topics and drafts long-form articles with references for editorial review." },
    { key: "seo_optimizer", name: "SEO Agent", type: "CONTENT", desc: "Optimises draft SEO titles, descriptions and internal linking suggestions." },
    { key: "geo_aeo", name: "GEO/AEO Agent", type: "CONTENT", desc: "Improves content structure for generative and answer engines (FAQ blocks, citations)." },
    { key: "fact_checker", name: "Fact-Checking Agent", type: "QUALITY", desc: "Verifies claims, sources and dates on drafts before approval; flags unsupported statements." },
    { key: "content_editor", name: "Content Editor Agent", type: "QUALITY", desc: "Reviews and improves drafted articles for clarity, structure and house style." },
    { key: "publisher", name: "Publishing Agent", type: "PUBLISHING", desc: "Publishes approved content on schedule; prevents duplicate publication." },
    { key: "monitoring", name: "Monitoring Agent", type: "MONITORING", desc: "Monitors research sources for reachability and data freshness; raises failure alerts." },
  ];
  for (const a of agentDefs) {
    await db.aiAgent.create({
      data: {
        key: a.key, name: a.name, type: a.type, description: a.desc,
        instructions: `You are the ${a.name} of the PropertyZentra Malaysian property research platform. Work only with verifiable public sources. Always include source attribution. Never fabricate statistics.`,
        model: "", status: "IDLE", // "" = platform model from Settings → AI provider
        runCount: a.key === "news_research" ? 14 : a.key === "monitoring" ? 8 : a.key === "orchestrator" ? 22 : 4,
        successCount: a.key === "news_research" ? 13 : a.key === "monitoring" ? 8 : a.key === "orchestrator" ? 21 : 4,
        lastRunAt: ["news_research", "monitoring", "orchestrator", "market_research"].includes(a.key) ? daysAgo(1) : daysAgo(5),
        costUsd: a.key === "news_research" ? 0.84 : 0.12, tokensUsed: a.key === "news_research" ? 41200 : 5800,
      },
    });
  }
}

export async function seedSources() {
  // ================= SOURCES =================
  const sources = [
    { name: "NAPIC / JPPH", type: "GOVERNMENT", url: "https://napic.jpph.gov.my", method: "API", level: "PUBLIC", notes: "Official property transaction portal. Licensed e-Data extracts used for market statistics.", reliability: 99, recs: 4820, sync: 3 },
    { name: "Department of Statistics Malaysia", type: "GOVERNMENT", url: "https://www.dosm.gov.my", method: "API", level: "PUBLIC", notes: "Population and housing census context.", reliability: 98, recs: 320, sync: 14 },
    { name: "Bank Negara Malaysia", type: "GOVERNMENT", url: "https://www.bnm.gov.my", method: "API", level: "PUBLIC", notes: "OPR/SBR decisions and monetary policy statements.", reliability: 99, recs: 96, sync: 2 },
    { name: "KPKT (Ministry of Housing)", type: "GOVERNMENT", url: "https://www.kpkt.gov.my", method: "CRAWL", level: "PUBLIC", notes: "Housing policy announcements and strata guidance.", reliability: 96, recs: 145, sync: 5 },
    { name: "iProperty Malaysia", type: "PORTAL", url: "https://www.iproperty.com.my", method: "MANUAL", level: "RESTRICTED", notes: "Listing trends research target only. Automated access requires a data agreement — not crawled.", reliability: 85, recs: 0, sync: null },
    { name: "PropertyGuru Malaysia", type: "PORTAL", url: "https://www.propertyguru.com.my", method: "MANUAL", level: "RESTRICTED", notes: "Listing trends research target only. Automated access requires a data agreement — not crawled.", reliability: 85, recs: 0, sync: null },
    { name: "The Edge Malaysia Property", type: "NEWS", url: "https://theedgemalaysia.com/property", method: "RSS", level: "PUBLIC", notes: "Property market reporting.", reliability: 94, recs: 1240, sync: 1 },
    { name: "Bernama Economy", type: "NEWS", url: "https://www.bernama.com/en/economy/", method: "RSS", level: "PUBLIC", notes: "National news agency; policy and market announcements.", reliability: 96, recs: 2210, sync: 1 },
    { name: "NST Business", type: "NEWS", url: "https://www.nst.com.my/business", method: "RSS", level: "PUBLIC", notes: "Business and property coverage.", reliability: 92, recs: 980, sync: 1 },
    { name: "The Star Property", type: "NEWS", url: "https://www.thestar.com.my/business/property", method: "RSS", level: "PUBLIC", notes: "Property section reporting.", reliability: 93, recs: 1520, sync: 1 },
    { name: "Malay Mail", type: "NEWS", url: "https://www.malaymail.com/news/malaysia", method: "RSS", level: "PUBLIC", notes: "General and housing coverage.", reliability: 91, recs: 760, sync: 2 },
    { name: "EdgeProp.my", type: "NEWS", url: "https://www.edgeprop.my", feedUrl: "https://www.edgeprop.my/rss.xml", method: "RSS", level: "PUBLIC", notes: "Malaysian property news (The Edge group): transactions, developers, policy, project features.", reliability: 92, recs: 0, sync: null },
    { name: "The Malaysian Reserve Property", type: "NEWS", url: "https://themalaysianreserve.com/category/property/", feedUrl: "https://themalaysianreserve.com/category/property/feed/", method: "RSS", level: "PUBLIC", notes: "Malaysian property and developer news.", reliability: 90, recs: 0, sync: null },
    { name: "BRICKZ.my", type: "PORTAL", url: "https://brickz.my", method: "MANUAL", level: "LICENSED", notes: "Licensed transaction database; subscription required for bulk access.", reliability: 90, recs: 0, sync: null },
  ];
  for (const s of sources) {
    await db.researchSource.create({
      data: { name: s.name, type: s.type, url: s.url, feedUrl: "feedUrl" in s ? s.feedUrl : null, method: s.method, accessLevel: s.level, status: "ACTIVE", notes: s.notes, reliability: s.reliability, recordsCollected: s.recs, lastCheckedAt: daysAgo(s.sync ?? 2), lastSyncAt: s.sync ? daysAgo(s.sync) : null },
    });
  }
}

export async function seedWorkflows() {
  // ================= WORKFLOWS =================
  const workflows = [
    { name: "Malaysian Property News Research", desc: "Searches Malaysian property news sources and drafts attributed summary entries for approval.", trigger: "SCHEDULE", interval: 120, steps: [{ agentKey: "news_research", params: { maxItems: 3 } }, { agentKey: "fact_checker", params: {} }], sources: ["The Edge Malaysia Property", "Bernama Economy", "NST Business", "The Star Property"], last: 4 },
    { name: "Banking Rate Monitoring", desc: "Checks bank home-loan product pages and drafts indicative rate updates for verification.", trigger: "SCHEDULE", interval: 1440, steps: [{ agentKey: "market_research", params: { topic: "banking_rates" } }, { agentKey: "fact_checker", params: {} }], sources: ["Bank Negara Malaysia", "NAPIC / JPPH"], last: 20 },
    { name: "Property Portal Listing Monitoring", desc: "Reviews listing trends. Requires licensed portal data agreements — runs in advisory mode only.", trigger: "SCHEDULE", interval: 360, steps: [{ agentKey: "property_data", params: {} }], sources: ["iProperty Malaysia", "PropertyGuru Malaysia"], last: null },
    { name: "NAPIC Market Data Update", desc: "Drafts monthly market statistic updates from official releases for approval.", trigger: "SCHEDULE", interval: 10080, steps: [{ agentKey: "market_research", params: { topic: "napic_release" } }], sources: ["NAPIC / JPPH", "Department of Statistics Malaysia"], last: 40 },
    { name: "Property Market Research Weekly", desc: "Weekly market research digest feeding the blog pipeline.", trigger: "SCHEDULE", interval: 10080, steps: [{ agentKey: "market_research", params: { topic: "weekly_digest" } }, { agentKey: "blog_writer", params: {} }], sources: ["The Edge Malaysia Property", "The Star Property"], last: 100 },
    { name: "Blog Research & Draft", desc: "Identifies topics from news flow and drafts one article for editorial review.", trigger: "SCHEDULE", interval: 1440, steps: [{ agentKey: "blog_writer", params: { topics: ["market", "financing"] } }], sources: ["Bernama Economy", "Malay Mail"], last: null },
    { name: "Blog Article Review & Publish", desc: "Editorial pass on drafts: editing, SEO metadata, then publisher hand-off for approved pieces.", trigger: "MANUAL", interval: null, steps: [{ agentKey: "content_editor", params: {} }, { agentKey: "seo_optimizer", params: {} }, { agentKey: "publisher", params: {} }], sources: [], last: null },
    { name: "SEO & Source Health Check", desc: "Weekly crawl of research sources for reachability; internal link and metadata audit.", trigger: "SCHEDULE", interval: 10080, steps: [{ agentKey: "monitoring", params: {} }, { agentKey: "seo_optimizer", params: { scope: "health" } }], sources: ["NAPIC / JPPH", "Bank Negara Malaysia", "KPKT (Ministry of Housing)"], last: 130 },
  ];
  for (const w of workflows) {
    await db.workflow.create({
      data: {
        name: w.name, description: w.desc, trigger: w.trigger, intervalMinutes: w.interval,
        status: "ACTIVE", requireApproval: true, timeoutMinutes: 10, maxRetries: 1,
        steps: JSON.stringify(w.steps), sourceNames: JSON.stringify(w.sources),
        lastRunAt: w.last ? daysAgo(w.last / 24) : null,
        nextRunAt: w.trigger === "SCHEDULE" && w.last ? new Date(Date.now() + w.interval * 60000 - (w.last * 3600000) % (w.interval * 60000)) : (w.trigger === "SCHEDULE" ? new Date(Date.now() + 30 * 60000) : null),
      },
    });
  }
}

export async function seedApprovals(admin: User) {
  // ================= APPROVALS =================
  const pendProps = await db.property.findMany({ where: { status: "PENDING" } });
  for (const p of pendProps) {
    await db.approval.create({
      data: { type: "PROPERTY", refId: p.id, title: p.title, summary: `Agent-submitted listing in ${p.city}. Asking RM${p.price.toLocaleString("en-MY")}. Verification: ${p.verification}.`, submittedBy: "property_data", source: "AI_AGENT", status: "PENDING", requestedAt: daysAgo(1) },
    });
  }
  const pendNews = await db.newsArticle.findMany({ where: { status: "PENDING" } });
  for (const n of pendNews) {
    await db.approval.create({
      data: { type: "NEWS", refId: n.id, title: n.title, summary: n.summary.slice(0, 200), submittedBy: "news_research", source: "AI_AGENT", status: "PENDING", requestedAt: daysAgo(1) },
    });
  }
  const reviewPost = await db.blogPost.findFirst({ where: { status: "IN_REVIEW" } });
  if (reviewPost) {
    await db.approval.create({ data: { type: "BLOG", refId: reviewPost.id, title: reviewPost.title, summary: "Draft article awaiting editorial approval before publishing.", submittedBy: "blog_writer", source: "AI_AGENT", status: "PENDING", requestedAt: daysAgo(1) } });
  }
  await db.approval.create({ data: { type: "MARKET_DATA", refId: "sample-batch-2025-10", title: "October 2025 market statistics batch", summary: "Draft monthly statistic update derived from NAPIC H1 2025 release commentary.", submittedBy: "market_research", source: "AI_AGENT", status: "PENDING", requestedAt: daysAgo(2) } });
  await db.approval.create({ data: { type: "NEWS", refId: "resolved-news-001", title: "OPR hold coverage (September MPC)", summary: "Approved and published following verification.", submittedBy: "news_research", source: "AI_AGENT", status: "APPROVED", notes: "Verified against BNM statement.", requestedAt: daysAgo(20), resolvedAt: daysAgo(19), resolvedBy: admin.name } });
  await db.approval.create({ data: { type: "PROPERTY", refId: "resolved-prop-001", title: "Setia Sky Residences park-facing unit", summary: "Agent listing approved with verified particulars.", submittedBy: "property_data", source: "ADMIN", status: "APPROVED", notes: "Documents checked by admin.", requestedAt: daysAgo(12), resolvedAt: daysAgo(11), resolvedBy: admin.name } });
}

export async function seedSystemLogs() {
  // ================= SYSTEM LOGS =================
  const logs: [string, string, string, string][] = [
    ["AUDIT", "auth", "login", "Admin logged in from 10.20.1.15"],
    ["INFO", "scheduler", "tick", "Workflow due check completed — no due workflows"],
    ["INFO", "news_research", "run", "News Research run completed: 2 summary drafts created, queued for approval"],
    ["INFO", "market_research", "run", "Banking rate check completed: no changes detected across 10 banks"],
    ["WARN", "property_data", "run", "Portal listing crawl skipped — no licensed data agreement configured"],
    ["INFO", "monitoring", "run", "Source health check: 10/12 sources reachable, BRICKZ.my requires subscription"],
    ["ERROR", "api", "request", "GET /api/properties?page=0 returned 500 (invalid page param) — fixed by validation"],
    ["AUDIT", "admin", "update", "Property PRP-1023 asking price updated RM615,000 -> RM598,000"],
    ["INFO", "publisher", "run", "Published approved article: fixed-vs-floating-sbr-opr-explained"],
    ["INFO", "scheduler", "tick", "Malaysian Property News Research executed on schedule (every 2 hours)"],
    ["WARN", "fact_checker", "run", "1 unsupported claim flagged in draft johor-corridor-2026-outlook"],
    ["AUDIT", "auth", "login", "Agent sarah.lim@propertyzentra.my logged in"],
    ["INFO", "seo_optimizer", "run", "SEO metadata refreshed for 3 published articles"],
    ["ERROR", "news_research", "run", "Upstream search timeout on attempt 1 — retried successfully"],
    ["INFO", "api", "request", "Inquiry received: viewing request for Sunway Velocity Two unit"],
    ["AUDIT", "admin", "approve", "Approval APR-004 approved: October 2025 market statistics batch"],
    ["INFO", "scheduler", "tick", "Workflow due check completed — 1 workflow due (Banking Rate Monitoring)"],
    ["WARN", "monitoring", "run", "iProperty Malaysia source blocked by robots policy — research target only"],
    ["INFO", "blog_writer", "run", "Draft created: klcc-subsale-market-watch-q4-2025 (IN_REVIEW)"],
    ["AUDIT", "auth", "register", "New user registration: nurul.huda personal account"],
    ["INFO", "orchestrator", "run", "Orchestrator assigned 3 tasks across agents (news, fact-check, monitoring)"],
    ["WARN", "api", "request", "Rate limit triggered on /api/properties (burst 30/min) — served 429"],
    ["INFO", "geo_aeo", "run", "FAQ schema blocks generated for 2 area guides"],
    ["AUDIT", "admin", "update", "Bank product rates verified for Maybank and CIMB (indicative)"],
    ["INFO", "scheduler", "tick", "NAPIC Market Data Update queued for next weekly window"],
    ["ERROR", "publisher", "run", "Publish blocked — duplicate slug detected (expected behaviour, deduplicated)"],
    ["INFO", "fact_checker", "run", "Stamp duty article verified against LHDN published rates"],
    ["AUDIT", "admin", "login", "Admin session renewed"],
  ];
  for (let i = 0; i < logs.length; i++) {
    const [level, source, action, message] = logs[i];
    await db.systemLog.create({ data: { level, source, action, message, meta: JSON.stringify({ host: "app-01" }), createdAt: daysAgo((i % 7) + 0.1 * (i % 5) + 0.05) } });
  }
}
