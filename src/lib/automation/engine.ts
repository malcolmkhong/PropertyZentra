/**
 * RumahIQ AI automation engine — REAL execution via the central AI provider
 * runtime.
 *
 * Agents perform genuine research (web search + LLM analysis) and produce
 * reviewable output (news drafts, blog drafts, research digests) that lands in
 * the Approval Center. Nothing is published silently unless the
 * `aiAutoPublish` setting is explicitly enabled.
 *
 * All LLM calls go through runAiCompletion() (src/lib/ai/runtime.ts) which
 * resolves the admin-configured provider, records usage/tokens/cost in the
 * AiUsageLog ledger and isolates provider differences in adapters.
 */
import { db } from "@/lib/db";
import { parseList } from "@/lib/format";
import { getZAI, runAiCompletion } from "@/lib/ai/runtime";
import type { AiCompletionUsage } from "@/lib/ai/runtime";
import { notifyAdmins } from "@/lib/notify";

export type RunLog = { ts: string; agentKey: string; level: "INFO" | "WARN" | "ERROR"; message: string };

const ZERO_USAGE: AiCompletionUsage = { promptTokens: 0, completionTokens: 0, estimated: false };

const g = globalThis as unknown as { __rumahiqRunning?: Set<string> };

function runningSet(): Set<string> {
  if (!g.__rumahiqRunning) g.__rumahiqRunning = new Set();
  return g.__rumahiqRunning;
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
}

function estTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

async function trackAgent(key: string, ok: boolean, tokens: number, costUsd: number, error?: string) {
  try {
    await db.aiAgent.update({
      where: { key },
      data: {
        runCount: { increment: 1 },
        successCount: ok ? { increment: 1 } : undefined,
        failureCount: ok ? undefined : { increment: 1 },
        tokensUsed: { increment: tokens },
        costUsd: { increment: Math.round(costUsd * 1000000) / 1000000 },
        lastRunAt: new Date(),
        status: ok ? "IDLE" : "ERROR",
        lastError: ok ? null : (error ?? "Run failed").slice(0, 400),
      },
    });
  } catch {
    // agent row may not exist in a fresh DB — ignore tracking failures
  }
}

/**
 * One structured LLM call through the central provider runtime. Returns the
 * parsed JSON payload (both flattened for direct field access and under
 * `parsed`) plus the recorded usage so agent runs can accumulate real
 * token/cost numbers.
 */
async function llmJson<T extends object>(system: string, user: string, operation: string): Promise<T & { parsed: T; usage: AiCompletionUsage; costUsd: number | null }> {
  const result = await runAiCompletion({ system, prompt: user, operation, temperature: 0.3 });
  const raw = result.text;
  // extract first JSON object/array from the response
  const start = raw.indexOf("{");
  const startArr = raw.indexOf("[");
  const from = startArr >= 0 && (startArr < start || start < 0) ? startArr : start;
  if (from < 0) throw new Error("LLM returned no JSON payload");
  const slice = raw.slice(from);
  for (let end = slice.length; end > 1; end--) {
    const candidate = slice.slice(0, end).trim();
    if (!candidate.endsWith("}") && !candidate.endsWith("]")) continue;
    try {
      const parsed = JSON.parse(candidate) as T;
      return {
        ...parsed,
        parsed,
        usage: { promptTokens: result.usage.promptTokens, completionTokens: result.usage.completionTokens, estimated: result.usage.estimated },
        costUsd: result.costUsd,
      };
    } catch {
      continue;
    }
  }
  throw new Error("LLM returned unparseable JSON");
}

type SearchResult = { url: string; name: string; snippet: string; host_name?: string; date?: string };

/**
 * Domain allowlist derived from the Research Sources registry (Q-fix: sources
 * were previously decorative — the engine now actually consults them).
 * Only ACTIVE, non-RESTRICTED, automated (non-MANUAL) sources constrain search;
 * RESTRICTED portals (iProperty / PropertyGuru) are never crawled.
 */
async function allowedSourceDomains(): Promise<string[]> {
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

function matchesAllowedDomain(url: string, domains: string[]): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    return domains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

/** Bump per-source collection stats for sources actually consulted. */
async function creditSourceUsage(urls: string[]): Promise<void> {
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

async function webSearch(zai: Awaited<ReturnType<typeof getZAI>>, query: string, num: number): Promise<SearchResult[]> {
  const res = (await zai.functions.invoke("web_search", { query, num })) as unknown;
  if (Array.isArray(res)) return res as SearchResult[];
  if (res && typeof res === "object" && Array.isArray((res as { results?: unknown[] }).results)) {
    return (res as { results: SearchResult[] }).results;
  }
  return [];
}

const NEWS_QUERIES = [
  "Malaysia property market news NAPIC latest",
  "Malaysia housing policy announcement government",
  "Bank Negara Malaysia mortgage financing announcement",
  "Klang Valley property development infrastructure news",
];

const BLOG_TOPICS = [
  "subsale property negotiation tips Malaysia",
  "rental yield investing Malaysia condos",
  "first time home buyer Malaysia financing",
  "MRT transit oriented development property value Malaysia",
];

const NEWS_CATEGORIES = ["MARKET", "POLICY", "FINANCING", "INFRASTRUCTURE", "INDUSTRY", "LEGAL"];

async function uniqueSlug(base: string, model: "newsArticle" | "blogPost"): Promise<string> {
  let slug = slugify(base) || `entry-${Date.now()}`;
  let n = 2;
  for (;;) {
    const exists =
      model === "newsArticle"
        ? await db.newsArticle.findUnique({ where: { slug } })
        : await db.blogPost.findUnique({ where: { slug } });
    if (!exists) return slug;
    slug = `${slugify(base)}-${n++}`;
  }
}

/**
 * Execute one agent by key. Returns the number of produced items.
 */
export async function runAgent(
  key: string,
  params: Record<string, unknown> = {},
  logs: RunLog[] = []
): Promise<number> {
  const push = (level: RunLog["level"], agentKey: string, message: string) =>
    logs.push({ ts: new Date().toISOString(), agentKey, level, message });

  const agent = await db.aiAgent.findUnique({ where: { key } });
  if (!agent) throw new Error(`Unknown agent: ${key}`);
  if (agent.status === "PAUSED") throw new Error(`Agent ${agent.name} is paused`);
  if (agent.costUsd >= agent.costLimitUsd) throw new Error(`Agent ${agent.name} reached its cost limit (US$${agent.costLimitUsd})`);

  await db.aiAgent.update({ where: { key }, data: { status: "RUNNING", lastError: null } });
  push("INFO", key, `Agent started: ${agent.name}`);

  let items = 0;
  let tokens = 0;
  let costUsd = 0;
  const addUsage = (usage: AiCompletionUsage | typeof ZERO_USAGE, cost: number | null) => {
    tokens += usage.promptTokens + usage.completionTokens;
    if (cost !== null) costUsd += cost;
  };
  try {
    const zai = await getZAI();

    switch (key) {
      case "news_research": {
        const maxItems = Math.min(4, Math.max(1, Number(params.maxItems) || 2));
        const query = NEWS_QUERIES[Math.floor(Date.now() / 3600000) % NEWS_QUERIES.length];
        push("INFO", key, `Searching web: "${query}"`);
        const results = await webSearch(zai, query, 12);
        tokens += estTokens(JSON.stringify(results));
        const domains = await allowedSourceDomains();
        let pool = results;
        if (domains.length > 0) {
          const constrained = results.filter((r) => r.url && matchesAllowedDomain(r.url, domains));
          if (constrained.length > 0) {
            pool = constrained;
            push("INFO", key, `Constrained to ${constrained.length} result(s) from registered sources (${domains.length} domains)`);
          } else {
            push("WARN", key, "No search results came from registered sources — falling back to the open web (sources may need review)");
          }
        } else {
          push("WARN", key, "No automated research sources registered — searching the open web");
        }
        for (const r of pool.slice(0, maxItems + 2)) {
          if (!r.url || !r.name) continue;
          const dupe = await db.newsArticle.findFirst({ where: { sourceUrl: r.url } });
          if (dupe) { push("INFO", key, `Duplicate source skipped: ${r.host_name ?? r.url}`); continue; }
          try {
            const draft = await llmJson<{ title: string; summary: string; category: string }>(
              'You are the News Research Agent of RumahIQ, a Malaysian property platform. Summarise the given search result into a neutral, factual news entry. Respond with JSON only: {"title": string (<=120 chars), "summary": string (<=280 chars, factual, no speculation), "category": one of MARKET|POLICY|FINANCING|INFRASTRUCTURE|INDUSTRY|LEGAL}. Never invent figures not present in the snippet.',
              JSON.stringify(r),
              `agent:${key}:news`
            );
            addUsage(draft.usage, draft.costUsd);
            const category = NEWS_CATEGORIES.includes(draft.category) ? draft.category : "MARKET";
            const created = await db.newsArticle.create({
              data: {
                slug: await uniqueSlug(draft.title || r.name, "newsArticle"),
                title: (draft.title || r.name).slice(0, 180),
                summary: (draft.summary || r.snippet || "").slice(0, 400),
                content: `AI-generated summary of the original report. Read the full article at the publisher link. Retrieved ${new Date().toISOString().slice(0, 10)} via the RumahIQ research pipeline.`,
                publisher: r.host_name ?? "Web source",
                sourceUrl: r.url,
                category,
                aiSummary: true,
                relatedAreas: "[]",
                relatedCategories: "[]",
                status: "PENDING",
                publishedAt: new Date(),
              },
            });
            await db.approval.create({
              data: {
                type: "NEWS", refId: created.id, title: created.title,
                summary: created.summary.slice(0, 200), submittedBy: "news_research",
                source: "AI_AGENT", status: "PENDING",
              },
            });
            items++;
            push("INFO", key, `Draft created: ${created.title}`);
            await creditSourceUsage([r.url]);
            if (items >= maxItems) break;
          } catch (e) {
            push("WARN", key, `Skipped one result: ${e instanceof Error ? e.message : "unknown"}`);
          }
        }
        break;
      }

      case "blog_writer": {
        const topics = Array.isArray(params.topics) ? (params.topics as string[]) : [];
        const topic = topics.length ? topics[Math.floor(Math.random() * topics.length)] : BLOG_TOPICS[Math.floor(Date.now() / 86400000) % BLOG_TOPICS.length];
        push("INFO", key, `Researching topic: ${topic}`);
        const facts = await webSearch(zai, `${topic} Malaysia`, 5);
        tokens += estTokens(JSON.stringify(facts));
        const draft = await llmJson<{ title: string; excerpt: string; content: string; tags: string[]; references: { label: string; url: string }[] }>(
          'You are the Blog Writer Agent of RumahIQ, a Malaysian subsale property platform. Write a practical, factual guide article for Malaysian home buyers. Use markdown with 3-5 "## " section headings, at most one table, and honest general guidance (no invented statistics). Respond with JSON only: {"title": string, "excerpt": string (<=200 chars), "content": string (markdown, 450-700 words), "tags": string[3], "references": [{"label": string, "url": string}] using ONLY the provided source URLs when possible}.',
          JSON.stringify({ topic, facts: facts.slice(0, 5) }),
          `agent:${key}:blog`
        );
        addUsage(draft.usage, draft.costUsd);
        const created = await db.blogPost.create({
          data: {
            slug: await uniqueSlug(draft.title, "blogPost"),
            title: draft.title.slice(0, 180),
            excerpt: draft.excerpt.slice(0, 300),
            content: draft.content,
            category: "Malaysia Property Market",
            tags: JSON.stringify((draft.tags ?? []).slice(0, 5)),
            author: "RumahIQ Research Desk (AI)",
            status: "IN_REVIEW",
            version: 1,
            seoTitle: draft.title.slice(0, 60),
            seoDescription: draft.excerpt.slice(0, 155),
            readingMinutes: Math.max(3, Math.round(draft.content.split(/\s+/).length / 200)),
            references: JSON.stringify((draft.references ?? []).slice(0, 6)),
            relatedAreas: "[]",
          },
        });
        await db.approval.create({
          data: {
            type: "BLOG", refId: created.id, title: created.title,
            summary: created.excerpt.slice(0, 200), submittedBy: "blog_writer",
            source: "AI_AGENT", status: "PENDING",
          },
        });
        items++;
        push("INFO", key, `Draft created for review: ${created.title}`);
        break;
      }

      case "market_research": {
        const topic = (params.topic as string) || ["napic_release", "banking_rates", "weekly_digest"][Math.floor(Date.now() / 86400000) % 3];
        const q = topic === "banking_rates" ? "Malaysia bank home loan rates current effective rate" : topic === "napic_release" ? "NAPIC property market report Malaysia latest release" : "Malaysia property market weekly research digest";
        push("INFO", key, `Researching: ${q}`);
        const results = await webSearch(zai, q, 6);
        const digest = await llmJson<{ headline: string; findings: string[]; sources: { label: string; url: string }[] }>(
          'You are the Market Research Agent of RumahIQ. Produce a short research digest from the provided search results. Only state what the sources state; mark uncertain items as "unverified". Respond with JSON only: {"headline": string (<=140 chars), "findings": string[2-4] (each <=200 chars), "sources": [{"label": string, "url": string}] (only real URLs from the input)}.',
          JSON.stringify({ query: q, results: results.slice(0, 6) }),
          `agent:${key}:digest`
        );
        addUsage(digest.usage, digest.costUsd);
        await db.approval.create({
          data: {
            type: "MARKET_DATA", refId: `digest-${Date.now()}`,
            title: digest.headline.slice(0, 180),
            summary: (digest.findings ?? []).join(" • ").slice(0, 400),
            payload: JSON.stringify({ topic, sources: digest.sources ?? [], findings: digest.findings }),
            submittedBy: "market_research", source: "AI_AGENT", status: "PENDING",
          },
        });
        items++;
        push("INFO", key, `Research digest queued for review: ${digest.headline}`);
        break;
      }

      case "property_data": {
        push(
          "WARN",
          key,
          "Portal listing collection skipped — iProperty/PropertyGuru access requires a licensed data agreement. No automated crawl was performed (compliance policy)."
        );
        break;
      }

      case "fact_checker": {
        const pending = await db.approval.findMany({ where: { status: "PENDING", type: { in: ["BLOG", "NEWS"] } }, orderBy: { requestedAt: "desc" }, take: 3 });
        const draftPosts = await db.blogPost.findMany({ where: { status: "IN_REVIEW" }, orderBy: { updatedAt: "desc" }, take: 2 });
        let issues = 0;
        for (const p of draftPosts) {
          const verdict = await llmJson<{ ok: boolean; issues: string[] }>(
            'You are the Fact-Checking Agent of RumahIQ. Review the article draft for unsupported factual claims, invented statistics, or outdated figures. Respond with JSON only: {"ok": boolean, "issues": string[] (empty if fine, each <=160 chars)}.',
            JSON.stringify({ title: p.title, content: p.content.slice(0, 4000) }),
            `agent:${key}:factcheck`
          );
          addUsage(verdict.usage, verdict.costUsd);
          if (!verdict.ok || (verdict.issues ?? []).length) {
            issues += (verdict.issues ?? []).length || 1;
            const approval = await db.approval.findFirst({ where: { refId: p.id, type: "BLOG", status: "PENDING" } });
            if (approval) {
              await db.approval.update({ where: { id: approval.id }, data: { notes: `Fact-check flags: ${(verdict.issues ?? []).join("; ") || "unsupported claim"}` } });
            }
            push("WARN", key, `Flags on draft "${p.title}": ${(verdict.issues ?? []).join("; ") || "unsupported claim"}`);
          } else {
            push("INFO", key, `Draft verified clean: ${p.title}`);
          }
        }
        for (const a of pending) {
          push("INFO", key, `Pending review item: ${a.title}`);
        }
        items = issues;
        break;
      }

      case "seo_optimizer": {
        const posts = await db.blogPost.findMany({
          where: {
            status: "PUBLISHED",
            OR: [{ seoTitle: null }, { seoDescription: null }, { seoTitle: "" }, { seoDescription: "" }],
          },
          take: 5,
        });
        for (const p of posts) {
          const meta = await llmJson<{ seoTitle: string; seoDescription: string }>(
            'You are the SEO Agent of RumahIQ. Generate search metadata. Respond with JSON only: {"seoTitle": string (<=60 chars), "seoDescription": string (<=155 chars)}.',
            JSON.stringify({ title: p.title, excerpt: p.excerpt }),
            `agent:${key}:seo`
          );
          addUsage(meta.usage, meta.costUsd);
          await db.blogPost.update({ where: { id: p.id }, data: { seoTitle: meta.seoTitle.slice(0, 60), seoDescription: meta.seoDescription.slice(0, 155) } });
          items++;
          push("INFO", key, `SEO metadata updated: ${p.title}`);
        }
        if (!items) push("INFO", key, "All published posts already carry SEO metadata");
        break;
      }

      case "content_editor": {
        const post = await db.blogPost.findFirst({ where: { status: "IN_REVIEW" }, orderBy: { updatedAt: "desc" } });
        if (!post) { push("INFO", key, "No drafts awaiting editorial review"); break; }
        const revised = await llmJson<{ content: string; editNote: string }>(
          'You are the Content Editor Agent of RumahIQ. Improve the draft for clarity and structure WITHOUT changing facts, figures or adding new claims. Keep markdown headings. Respond with JSON only: {"content": string (full revised markdown), "editNote": string (<=140 chars)}.',
          JSON.stringify({ title: post.title, content: post.content.slice(0, 5000) }),
          `agent:${key}:edit`
        );
        addUsage(revised.usage, revised.costUsd);
        await db.articleVersion.create({ data: { postId: post.id, version: post.version, title: post.title, content: post.content, editedBy: "content_editor" } });
        await db.blogPost.update({ where: { id: post.id }, data: { content: revised.content, version: { increment: 1 } } });
        items++;
        push("INFO", key, `Editorial revision applied to: ${post.title} (${revised.editNote})`);
        break;
      }

      case "publisher": {
        const approved = await db.blogPost.findMany({ where: { status: "APPROVED" }, take: 5 });
        for (const p of approved) {
          await db.blogPost.update({ where: { id: p.id }, data: { status: "PUBLISHED", publishedAt: p.publishedAt ?? new Date() } });
          items++;
          push("INFO", key, `Published: ${p.title}`);
        }
        const auto = await db.setting.findUnique({ where: { key: "aiAutoPublish" } });
        if (auto?.value === "true") {
          const pendingNews = await db.newsArticle.findMany({ where: { status: "PENDING" }, take: 5 });
          for (const n of pendingNews) {
            await db.newsArticle.update({ where: { id: n.id }, data: { status: "PUBLISHED", verifiedAt: new Date() } });
            items++;
            push("WARN", key, `Auto-published (aiAutoPublish=true): ${n.title}`);
          }
        }
        if (!items) push("INFO", key, "Nothing queued for publishing");
        break;
      }

      case "monitoring": {
        const sources = await db.researchSource.findMany({ where: { status: { in: ["ACTIVE", "INACTIVE"] } }, take: 8 });
        for (const s of sources) {
          const ok = await checkSourceUrl(s.url);
          await db.researchSource.update({
            where: { name: s.name },
            data: { lastCheckedAt: new Date(), ...(ok ? { lastSyncAt: new Date(), status: "ACTIVE" } : { status: "INACTIVE" }) },
          });
          items++;
          push(ok ? "INFO" : "WARN", key, `Source ${ok ? "reachable" : "unreachable"}: ${s.name}`);
        }
        break;
      }

      case "geo_aeo": {
        const posts = await db.blogPost.findMany({ where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, take: 3 });
        for (const p of posts) {
          const audit = await llmJson<{ score: number; advice: string }>(
            'You are the GEO/AEO Agent of RumahIQ. Audit the article for answer-engine readiness: clear question-style headings, concise factual answers, citations. Respond with JSON only: {"score": number 0-100, "advice": string (<=200 chars)}.',
            JSON.stringify({ title: p.title, headings: p.content.split("\n").filter((l) => l.startsWith("## ")).slice(0, 10) }),
            `agent:${key}:aeo`
          );
          addUsage(audit.usage, audit.costUsd);
          push("INFO", key, `AEO audit "${p.title}": score ${audit.score}/100 — ${audit.advice}`);
          items++;
        }
        break;
      }

      case "orchestrator": {
        const [pendingApprovals, drafts, pendingNews, activeWorkflows] = await Promise.all([
          db.approval.count({ where: { status: "PENDING" } }),
          db.blogPost.count({ where: { status: "IN_REVIEW" } }),
          db.newsArticle.count({ where: { status: "PENDING" } }),
          db.workflow.count({ where: { status: "ACTIVE" } }),
        ]);
        push("INFO", key, `System queue: ${pendingApprovals} approvals pending, ${drafts} drafts in review, ${pendingNews} news pending, ${activeWorkflows} active workflows.`);
        if (pendingApprovals === 0 && drafts === 0 && pendingNews === 0) {
          push("INFO", key, "Queue empty — assigning a news research task to keep the pipeline warm.");
          items = await runAgent("news_research", { maxItems: 1 }, logs);
        }
        break;
      }

      default:
        throw new Error(`Agent "${key}" has no executable implementation`);
    }

    push("INFO", key, `Agent finished: ${items} item(s) produced`);
    await trackAgent(key, true, tokens, costUsd);
    return items;
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    push("ERROR", key, message);
    await trackAgent(key, false, tokens, costUsd, message);
    // Proactively tell admins — failures must never be silent.
    await notifyAdmins(
      `Copilot "${agent.name}" run failed`,
      message,
      "/admin/copilots"
    );
    throw e;
  }
}

async function checkSourceUrl(url: string, timeoutMs = 8000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: controller.signal, headers: { "User-Agent": "RumahIQ-Research/1.0 (compliance check)" } });
    clearTimeout(t);
    return res.ok || (res.status >= 300 && res.status < 400) || res.status === 403 || res.status === 401 || res.status === 429;
  } catch {
    return false;
  }
}

export async function runOneSourceCheck(name: string): Promise<{ reachable: boolean; status: string }> {
  const s = await db.researchSource.findUnique({ where: { name } });
  if (!s) throw new Error("Source not found");
  const reachable = await checkSourceUrl(s.url);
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
      message: `Source check: ${name} — ${reachable ? "reachable" : "unreachable"} (${s.url})`,
    },
  });
  return { reachable, status };
}

/**
 * Execute a workflow: each step runs a real agent; results are journalled.
 */
export async function runWorkflow(workflowId: string, trigger: "MANUAL" | "SCHEDULE" = "MANUAL"): Promise<{ id: string; status: string; itemsCreated: number; summary: string; error?: string }> {
  const set = runningSet();
  if (set.has(workflowId)) throw new Error("This workflow is already running — wait for the current run to finish");
  set.add(workflowId);
  try {
    const wf = await db.workflow.findUnique({ where: { id: workflowId } });
    if (!wf) throw new Error("Workflow not found");
    if (wf.status !== "ACTIVE") throw new Error("Workflow is paused");

    const run = await db.workflowRun.create({
      data: { workflowId, status: "RUNNING", trigger },
    });
    const logs: RunLog[] = [];
    logs.push({ ts: new Date().toISOString(), agentKey: "orchestrator", level: "INFO", message: `Workflow "${wf.name}" started (${trigger})` });

    const steps = parseList<{ agentKey: string; params?: Record<string, unknown> }>(wf.steps);
    let items = 0;
    let failures = 0;
    let firstError: string | undefined;

    for (const step of steps) {
      try {
        items += await runAgent(step.agentKey, step.params ?? {}, logs);
      } catch (e) {
        failures++;
        const msg = e instanceof Error ? e.message : "unknown error";
        firstError = firstError ?? `${step.agentKey}: ${msg}`;
      }
    }

    const status = failures === 0 ? "SUCCESS" : failures === steps.length ? "FAILED" : "PARTIAL";
    const started = run.startedAt;
    const durationMs = Date.now() - started.getTime();
    const summary = `${items} item(s) produced · ${steps.length - failures}/${steps.length} steps ok`;

    await db.workflowRun.update({
      where: { id: run.id },
      data: { status, finishedAt: new Date(), durationMs, itemsCreated: items, summary, error: firstError, logs: JSON.stringify(logs) },
    });

    const nextRunAt = wf.trigger === "SCHEDULE" && wf.intervalMinutes && wf.status === "ACTIVE"
      ? new Date(Date.now() + wf.intervalMinutes * 60000)
      : null;
    await db.workflow.update({ where: { id: workflowId }, data: { lastRunAt: new Date(), nextRunAt } });

    await db.systemLog.create({
      data: {
        level: status === "FAILED" ? "ERROR" : "INFO",
        source: "scheduler",
        action: "workflow_run",
        message: `Workflow "${wf.name}" ${trigger.toLowerCase()} run ${status.toLowerCase()}: ${summary}`,
        meta: JSON.stringify({ runId: run.id, items }),
      },
    });

    // Surface workflow failures to admins (never silent).
    if (status === "FAILED" || status === "PARTIAL") {
      await notifyAdmins(
        `Workflow "${wf.name}" finished with status ${status}`,
        firstError ?? summary,
        "/admin/workflows"
      );
    }

    return { id: run.id, status, itemsCreated: items, summary, error: firstError };
  } finally {
    set.delete(workflowId);
  }
}
