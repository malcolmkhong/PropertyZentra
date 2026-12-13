/**
 * Research copilots — find Malaysian property news and facts, then draft
 * reviewable output (news entries, blog drafts, research digests) that lands
 * in the Approval Center.
 */
import { db } from "@/lib/core/db";
import { BLOG_TOPICS, MARKET_TOPICS } from "@/lib/automation/agent-params";
import { NEWS_CATEGORIES, contentSlug, uniqueContentSlug } from "@/lib/services/content";
import { llmJson } from "@/lib/automation/llm";
import { allowedSourceDomains, creditSourceUsage, matchesAllowedDomain } from "@/lib/automation/research";
import type { CopilotHandler } from "./types";
import { errorMessage } from "@/lib/core/api-client";

const NEWS_QUERIES = [
  "Malaysia property market news NAPIC latest",
  "Malaysia housing policy announcement government",
  "Bank Negara Malaysia mortgage financing announcement",
  "Klang Valley property development infrastructure news",
];

export const researchCopilots: Record<string, CopilotHandler> = {
  async news_research(run) {
    const { key, params, ai, push, search, addUsage } = run;
    let items = 0;
    const maxItems = Math.min(4, Math.max(1, Number(params.maxItems) || 2));
    const query = NEWS_QUERIES[Math.floor(Date.now() / 3600000) % NEWS_QUERIES.length];
    push("INFO", `Researching: "${query}"`);
    const results = await search(query, 12);
    const domains = await allowedSourceDomains();
    let pool = results;
    if (domains.length > 0) {
      const constrained = results.filter((r) => r.url && matchesAllowedDomain(r.url, domains));
      if (constrained.length > 0) {
        pool = constrained;
        push("INFO", `Constrained to ${constrained.length} result(s) from registered sources (${domains.length} domains)`);
      } else {
        push("WARN", "No search results came from registered sources — falling back to the open web (sources may need review)");
      }
    } else {
      push("WARN", "No automated research sources registered — searching the open web");
    }
    for (const result of pool.slice(0, maxItems + 2)) {
      if (!result.url || !result.name) continue;
      const dupe = await db.newsArticle.findFirst({ where: { sourceUrl: result.url } });
      if (dupe) { push("INFO", `Duplicate source skipped: ${result.host_name ?? result.url}`); continue; }
      try {
        const draft = await llmJson<{ title: string; summary: string; category: string }>(
          'You are the News Research Agent of PropertyZentra, a Malaysian property platform. Summarise the given search result into a neutral, factual news entry. Respond with JSON only: {"title": string (<=120 chars), "summary": string (<=280 chars, factual, no speculation), "category": one of MARKET|POLICY|FINANCING|INFRASTRUCTURE|INDUSTRY|LEGAL}. Never invent figures not present in the snippet.',
          JSON.stringify(result),
          `agent:${key}:news`,
          ai
        );
        addUsage(draft.usage, draft.costUsd);
        const category = NEWS_CATEGORIES.includes(draft.category) ? draft.category : "MARKET";
        const created = await db.newsArticle.create({
          data: {
            slug: await uniqueContentSlug("news", contentSlug(draft.title || result.name, "news")),
            title: (draft.title || result.name).slice(0, 180),
            summary: (draft.summary || result.snippet || "").slice(0, 400),
            content: `AI-generated summary of the original report. Read the full article at the publisher link. Retrieved ${new Date().toISOString().slice(0, 10)} via the PropertyZentra research pipeline.`,
            publisher: result.host_name ?? "Web source",
            sourceUrl: result.url,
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
        push("INFO", `Draft created: ${created.title}`);
        await creditSourceUsage([result.url]);
        if (items >= maxItems) break;
      } catch (e) {
        push("WARN", `Skipped one result: ${errorMessage(e, "unknown")}`);
      }
    }
    return items;
  },

  async blog_writer(run) {
    const { key, params, ai, push, search, addUsage } = run;
    let items = 0;
    const topics = Array.isArray(params.topics) ? (params.topics as string[]) : [];
    const topic = topics.length ? topics[Math.floor(Math.random() * topics.length)] : BLOG_TOPICS[Math.floor(Date.now() / 86400000) % BLOG_TOPICS.length];
    push("INFO", `Researching topic: ${topic}`);
    const facts = await search(`${topic} Malaysia`, 5);
    const draft = await llmJson<{ title: string; excerpt: string; content: string; tags: string[]; references: { label: string; url: string }[] }>(
      'You are the Blog Writer Agent of PropertyZentra, a Malaysian subsale property platform. Write a practical, factual guide article for Malaysian home buyers. Use markdown with 3-5 "## " section headings, at most one table, and honest general guidance (no invented statistics). Respond with JSON only: {"title": string, "excerpt": string (<=200 chars), "content": string (markdown, 450-700 words), "tags": string[3], "references": [{"label": string, "url": string}] using ONLY the provided source URLs when possible}.',
      JSON.stringify({ topic, facts: facts.slice(0, 5) }),
      `agent:${key}:blog`,
      ai
    );
    addUsage(draft.usage, draft.costUsd);
    const created = await db.blogPost.create({
      data: {
        slug: await uniqueContentSlug("blog", contentSlug(draft.title, "post")),
        title: draft.title.slice(0, 180),
        excerpt: draft.excerpt.slice(0, 300),
        content: draft.content,
        category: "Malaysia Property Market",
        tags: JSON.stringify((draft.tags ?? []).slice(0, 5)),
        author: "PropertyZentra Research Desk (AI)",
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
    push("INFO", `Draft created for review: ${created.title}`);
    return items;
  },

  async market_research(run) {
    const { key, params, ai, push, search, addUsage } = run;
    let items = 0;
    const topic = (params.topic as string) || MARKET_TOPICS[Math.floor(Date.now() / 86400000) % MARKET_TOPICS.length].value;
    const q = topic === "banking_rates" ? "Malaysia bank home loan rates current effective rate" : topic === "napic_release" ? "NAPIC property market report Malaysia latest release" : "Malaysia property market weekly research digest";
    push("INFO", `Researching: ${q}`);
    const results = await search(q, 6);
    const digest = await llmJson<{ headline: string; findings: string[]; sources: { label: string; url: string }[] }>(
      'You are the Market Research Agent of PropertyZentra. Produce a short research digest from the provided search results. Only state what the sources state; mark uncertain items as "unverified". Respond with JSON only: {"headline": string (<=140 chars), "findings": string[2-4] (each <=200 chars), "sources": [{"label": string, "url": string}] (only real URLs from the input)}.',
      JSON.stringify({ query: q, results: results.slice(0, 6) }),
      `agent:${key}:digest`,
      ai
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
    push("INFO", `Research digest queued for review: ${digest.headline}`);
    return items;
  },
};
