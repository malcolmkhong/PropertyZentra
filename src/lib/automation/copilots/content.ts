/**
 * Content copilots — review, improve, optimise and publish blog and news
 * content that is already in the system.
 */
import { db } from "@/lib/core/db";
import { closePendingApprovals } from "@/lib/approvals/approvals";
import { llmJson } from "@/lib/automation/llm";
import type { CopilotHandler } from "./types";

export const contentCopilots: Record<string, CopilotHandler> = {
  async fact_checker(run) {
    const { key, ai, push, addUsage } = run;
    let items = 0;
    const pending = await db.approval.findMany({ where: { status: "PENDING", type: { in: ["BLOG", "NEWS"] } }, orderBy: { requestedAt: "desc" }, take: 3 });
    const draftPosts = await db.blogPost.findMany({ where: { status: "IN_REVIEW" }, orderBy: { updatedAt: "desc" }, take: 2 });
    let issues = 0;
    for (const p of draftPosts) {
      const verdict = await llmJson<{ ok: boolean; issues: string[] }>(
        'You are the Fact-Checking Agent of PropertyZentra. Review the article draft for unsupported factual claims, invented statistics, or outdated figures. Respond with JSON only: {"ok": boolean, "issues": string[] (empty if fine, each <=160 chars)}.',
        JSON.stringify({ title: p.title, content: p.content.slice(0, 4000) }),
        `agent:${key}:factcheck`,
        ai
      );
      addUsage(verdict.usage, verdict.costUsd);
      if (!verdict.ok || (verdict.issues ?? []).length) {
        issues += (verdict.issues ?? []).length || 1;
        const approval = await db.approval.findFirst({ where: { refId: p.id, type: "BLOG", status: "PENDING" } });
        if (approval) {
          await db.approval.update({ where: { id: approval.id }, data: { notes: `Fact-check flags: ${(verdict.issues ?? []).join("; ") || "unsupported claim"}` } });
        }
        push("WARN", `Flags on draft "${p.title}": ${(verdict.issues ?? []).join("; ") || "unsupported claim"}`);
      } else {
        push("INFO", `Draft verified clean: ${p.title}`);
      }
    }
    for (const a of pending) {
      push("INFO", `Pending review item: ${a.title}`);
    }
    items = issues;
    return items;
  },

  async seo_optimizer(run) {
    const { key, ai, push, addUsage } = run;
    let items = 0;
    const posts = await db.blogPost.findMany({
      where: {
        status: "PUBLISHED",
        OR: [{ seoTitle: null }, { seoDescription: null }, { seoTitle: "" }, { seoDescription: "" }],
      },
      take: 5,
    });
    for (const p of posts) {
      const meta = await llmJson<{ seoTitle: string; seoDescription: string }>(
        'You are the SEO Agent of PropertyZentra. Generate search metadata. Respond with JSON only: {"seoTitle": string (<=60 chars), "seoDescription": string (<=155 chars)}.',
        JSON.stringify({ title: p.title, excerpt: p.excerpt }),
        `agent:${key}:seo`,
        ai
      );
      addUsage(meta.usage, meta.costUsd);
      await db.blogPost.update({ where: { id: p.id }, data: { seoTitle: meta.seoTitle.slice(0, 60), seoDescription: meta.seoDescription.slice(0, 155) } });
      items++;
      push("INFO", `SEO metadata updated: ${p.title}`);
    }
    if (!items) push("INFO", "All published posts already carry SEO metadata");
    return items;
  },

  async content_editor(run) {
    const { key, ai, push, addUsage } = run;
    let items = 0;
    const post = await db.blogPost.findFirst({ where: { status: "IN_REVIEW" }, orderBy: { updatedAt: "desc" } });
    if (!post) { push("INFO", "No drafts awaiting editorial review"); return items; }
    const revised = await llmJson<{ content: string; editNote: string }>(
      'You are the Content Editor Agent of PropertyZentra. Improve the draft for clarity and structure WITHOUT changing facts, figures or adding new claims. Keep markdown headings. Respond with JSON only: {"content": string (full revised markdown), "editNote": string (<=140 chars)}.',
      JSON.stringify({ title: post.title, content: post.content.slice(0, 5000) }),
      `agent:${key}:edit`,
      ai
    );
    addUsage(revised.usage, revised.costUsd);
    await db.articleVersion.create({ data: { postId: post.id, version: post.version, title: post.title, content: post.content, editedBy: "content_editor" } });
    await db.blogPost.update({ where: { id: post.id }, data: { content: revised.content, version: { increment: 1 } } });
    items++;
    push("INFO", `Editorial revision applied to: ${post.title} (${revised.editNote})`);
    return items;
  },

  async publisher(run) {
    const { push } = run;
    let items = 0;
    const approved = await db.blogPost.findMany({ where: { status: "APPROVED" }, take: 5 });
    for (const p of approved) {
      await db.blogPost.update({ where: { id: p.id }, data: { status: "PUBLISHED", publishedAt: p.publishedAt ?? new Date() } });
      await closePendingApprovals("BLOG", p.id, "APPROVED", "publisher", "Published by the Publisher copilot");
      items++;
      push("INFO", `Published: ${p.title}`);
    }
    const auto = await db.setting.findUnique({ where: { key: "aiAutoPublish" } });
    if (auto?.value === "true") {
      const pendingNews = await db.newsArticle.findMany({ where: { status: "PENDING" }, take: 5 });
      for (const n of pendingNews) {
        await db.newsArticle.update({ where: { id: n.id }, data: { status: "PUBLISHED", verifiedAt: new Date() } });
        await closePendingApprovals("NEWS", n.id, "APPROVED", "publisher", "Auto-published by the Publisher copilot (aiAutoPublish on)");
        items++;
        push("WARN", `Auto-published (aiAutoPublish=true): ${n.title}`);
      }
    }
    if (!items) push("INFO", "Nothing queued for publishing");
    return items;
  },

  async geo_aeo(run) {
    const { key, ai, push, addUsage } = run;
    let items = 0;
    const posts = await db.blogPost.findMany({ where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, take: 3 });
    for (const p of posts) {
      const audit = await llmJson<{ score: number; advice: string }>(
        'You are the GEO/AEO Agent of PropertyZentra. Audit the article for answer-engine readiness: clear question-style headings, concise factual answers, citations. Respond with JSON only: {"score": number 0-100, "advice": string (<=200 chars)}.',
        JSON.stringify({ title: p.title, headings: p.content.split("\n").filter((l) => l.startsWith("## ")).slice(0, 10) }),
        `agent:${key}:aeo`,
        ai
      );
      addUsage(audit.usage, audit.costUsd);
      push("INFO", `AEO audit "${p.title}": score ${audit.score}/100 — ${audit.advice}`);
      items++;
    }
    return items;
  },
};
