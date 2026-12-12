/**
 * Content tools — blog articles and news. Writes call services/content.ts, the same functions
 * as the admin blog / news routes: field rules, clearing optional fields with null / "",
 * versioning, future-only scheduling and the separate publish / archive steps.
 */
import { db } from "@/lib/core/db";
import {
  BLOG_EDIT_FIELDS, BLOG_STATUSES, NEWS_EDIT_FIELDS, NEWS_STATUSES, checkBlogPostInput, checkBlogPostUpdate, checkBlogStatus, checkNewsArticleInput,
  checkNewsArticleUpdate, createBlogPost, createNewsArticle, setBlogStatus, setNewsStatus, updateBlogPost, updateNewsArticle, type ContentActor,
} from "@/lib/services/content";
import { parseChoice } from "@/lib/services/service-utils";
import { argText, codeLabel, has, pickOne, rejectUnknownArgs, countText, limitArg, whenText, preflightPassed, malaysiaDateTimeArg } from "./shared";
import type { ToolArgs, ToolContext, ExecutorMap } from "./types";

const actorOf = (ctx: ToolContext): ContentActor => ({ id: ctx.userId, name: ctx.userName, via: "ai_chat" });

/** The edit fields that were passed; the tools' newSlug is the forms' slug (for the tools, slug finds the record). */
function editBody(args: ToolArgs, fields: readonly string[]): ToolArgs {
  const body: ToolArgs = {};
  for (const k of fields) if (k !== "slug" && has(args, k)) body[k] = args[k];
  if (has(args, "newSlug")) body.slug = args.newSlug;
  return body;
}

/** A status this tool may set (of `all`), or undefined; a valid but separate-step status is refused with `refusal`. */
function statusArg(args: ToolArgs, all: string[], allowed: string[], refusal: string): string | undefined {
  const status = parseChoice(args.status, all, "status");
  if (status && !allowed.includes(status)) throw new Error(refusal);
  return status ?? undefined;
}

async function resolveBlogPost(ref: string | undefined) {
  if (!ref) throw new Error("id (blog post id, slug or exact title) is required");
  const direct = await db.blogPost.findFirst({ where: { OR: [{ id: ref }, { slug: ref }] } });
  if (direct) return direct;
  const matches = await db.blogPost.findMany({ where: { title: { contains: ref } }, take: 5 });
  return pickOne(ref, matches, (p) => p.title, (p) => p.slug, "Blog post");
}

async function resolveNewsArticle(ref: string | undefined) {
  if (!ref) throw new Error("id (news id, slug or exact title) is required");
  const direct = await db.newsArticle.findFirst({ where: { OR: [{ id: ref }, { slug: ref }] } });
  if (direct) return direct;
  const matches = await db.newsArticle.findMany({ where: { title: { contains: ref } }, take: 5 });
  return pickOne(ref, matches, (n) => n.title, (n) => n.slug, "News entry");
}
export const contentExecutors: ExecutorMap = {
  // ---- Reads: content (admin) ----
  async blog_list(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["status", "query", "limit"]);
    const status = parseChoice(args.status, BLOG_STATUSES, "status", { REVIEW: "IN_REVIEW", LIVE: "PUBLISHED" });
    const query = argText(args, "query");
    const where = { ...(status ? { status } : {}), ...(query ? { OR: [{ title: { contains: query } }, { slug: { contains: query } }] } : {}) };
    const [total, posts] = await Promise.all([
      db.blogPost.count({ where }),
      db.blogPost.findMany({ where, orderBy: { updatedAt: "desc" }, take: limitArg(args, 10, 30), select: { id: true, slug: true, title: true, status: true, author: true, category: true, updatedAt: true, scheduledAt: true } }),
    ]);
    return {
      summary: posts.length
        ? `Blog posts${status ? ` with status ${codeLabel(status)}` : ""}${query ? ` matching "${query}"` : ""}, last edited first: ${countText(posts.length, total, "post(s)")}.\n${posts.map((p, i) => `${i + 1}. "${p.title}" [${codeLabel(p.status)}${p.scheduledAt && p.status === "SCHEDULED" ? ` for ${whenText(p.scheduledAt)}` : ""}] ${codeLabel(p.category)}, by ${p.author}, edited ${whenText(p.updatedAt)} · id ${p.id} · slug ${p.slug}`).join("\n")}`
        : "No blog posts match.",
      table: { columns: ["Title", "Status", "Author"], rows: posts.map((p) => [p.title, codeLabel(p.status), p.author]) },
      link: "/admin/blog",
    };
  },

  async news_list(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["status", "query", "limit"]);
    const status = parseChoice(args.status, NEWS_STATUSES, "status", { LIVE: "PUBLISHED", DRAFT: "PENDING" });
    const query = argText(args, "query");
    const where = { ...(status ? { status } : {}), ...(query ? { OR: [{ title: { contains: query } }, { publisher: { contains: query } }] } : {}) };
    const [total, news] = await Promise.all([
      db.newsArticle.count({ where }),
      db.newsArticle.findMany({ where, orderBy: { createdAt: "desc" }, take: limitArg(args, 10, 30), select: { id: true, slug: true, title: true, status: true, publisher: true, category: true, createdAt: true } }),
    ]);
    return {
      summary: news.length
        ? `News entries${status ? ` with status ${codeLabel(status)}` : ""}${query ? ` matching "${query}"` : ""}, newest first: ${countText(news.length, total, "entry(ies)")}.\n${news.map((n, i) => `${i + 1}. "${n.title}" [${codeLabel(n.status)}] ${codeLabel(n.category)}, source ${n.publisher}, added ${whenText(n.createdAt)} · id ${n.id} · slug ${n.slug}`).join("\n")}`
        : "No news entries match.",
      table: { columns: ["Title", "Status", "Publisher"], rows: news.map((n) => [n.title, codeLabel(n.status), n.publisher]) },
      link: "/admin/news",
    };
  },
  async blog_create_draft(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["title", "excerpt", "content", "category", "slug", "cover", "author", "tags", "relatedAreas", "references", "seoTitle", "seoDescription"]);
    // same rules as POST /api/admin/blog; AI drafts always start IN_REVIEW with an Approval Center entry
    const body = { ...args, author: argText(args, "author") ?? `${ctx.userName} (AI assistant)`, status: "IN_REVIEW" };
    if (ctx.dryRun) {
      checkBlogPostInput(body);
      return preflightPassed({ target: { label: `New blog draft "${argText(args, "title")}"`, href: "/admin/blog" } });
    }
    const created = await createBlogPost(body, actorOf(ctx));
    await db.approval.create({ data: { type: "BLOG", refId: created.id, title: created.title, summary: created.excerpt.slice(0, 200), submittedBy: "ai_chat", source: "AI_AGENT", status: "PENDING" } });
    return {
      summary: `Blog draft "${created.title}" created (IN_REVIEW, category ${created.category}; id ${created.id}, slug ${created.slug}) and queued in the Approval Center — it publishes only after an admin approves it.`,
      data: { kind: "summary", item: { id: created.id, slug: created.slug, title: created.title } },
      link: "/admin/approvals",
    };
  },

  async news_create_draft(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["title", "summary", "sourceUrl", "publisher", "content", "category", "slug", "cover", "relatedAreas", "relatedCategories"]);
    // same rules as POST /api/admin/news; AI drafts are attributed summaries (aiSummary) and start PENDING with an approval
    const body = { ...args, aiSummary: true, status: "PENDING" };
    if (ctx.dryRun) {
      checkNewsArticleInput(body);
      return preflightPassed({ target: { label: `New news draft "${argText(args, "title")}"`, href: "/admin/news" } });
    }
    const created = await createNewsArticle(body, actorOf(ctx));
    await db.approval.create({ data: { type: "NEWS", refId: created.id, title: created.title, summary: created.summary.slice(0, 200), submittedBy: "ai_chat", source: "AI_AGENT", status: "PENDING" } });
    return {
      summary: `News draft "${created.title}" (${created.category}, source ${created.publisher}; id ${created.id}, slug ${created.slug}) created (PENDING) and queued in the Approval Center.`,
      data: { kind: "summary", item: { id: created.id, slug: created.slug, title: created.title } },
      link: "/admin/approvals",
    };
  },

  // ---- Writes: blog (services/content — same rules as PATCH /api/admin/blog/[id]) ----
  async blog_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", "slug", "newSlug", ...BLOG_EDIT_FIELDS, "status"]);
    const post = await resolveBlogPost(argText(args, "id") ?? argText(args, "slug"));
    const fields = editBody(args, BLOG_EDIT_FIELDS);
    const status = statusArg(args, BLOG_STATUSES, ["DRAFT", "IN_REVIEW", "APPROVED"], "Here the status may only be DRAFT, IN_REVIEW or APPROVED — publishing, scheduling and archiving are separate steps (\"Publish blog post\", \"Archive blog post\")");
    if (Object.keys(fields).length === 0 && !status) throw new Error("Nothing to update — pass at least one field");
    if (Object.keys(fields).length > 0) await checkBlogPostUpdate(post.id, fields);
    if (status) await checkBlogStatus(post.id, { status });
    if (ctx.dryRun) return preflightPassed({ target: { label: post.title, href: "/admin/blog" }, before: post });
    const edit = Object.keys(fields).length > 0 ? await updateBlogPost(post.id, fields, actorOf(ctx)) : null;
    const moved = status ? await setBlogStatus(post.id, { status }, actorOf(ctx)) : null;
    const item = moved?.item ?? edit!.item;
    return {
      summary: `Blog post "${item.title}" (id ${item.id}, slug ${item.slug}) updated (${[...(edit?.fields ?? []), ...(moved?.changed ? ["status"] : [])].join(", ") || "no change"}).${edit?.versioned ? ` Previous revision saved as v${post.version}; now v${edit.item.version}.` : ""} Status: ${item.status}.`,
      data: { kind: "summary", item: { id: item.id, slug: item.slug, title: item.title, status: item.status, version: item.version } },
      link: "/admin/blog",
    };
  },

  async blog_publish(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", "slug", "scheduledAt"]);
    const post = await resolveBlogPost(argText(args, "id") ?? argText(args, "slug"));
    const scheduledAt = malaysiaDateTimeArg(args, "scheduledAt");
    if (!scheduledAt && post.status === "PUBLISHED") throw new Error(`"${post.title}" is already published`);
    const change = scheduledAt ? { status: "SCHEDULED", scheduledAt } : { status: "PUBLISHED", publishedAt: new Date().toISOString() };
    await checkBlogStatus(post.id, change);
    if (ctx.dryRun) return preflightPassed({ target: { label: post.title, href: "/admin/blog" }, before: { status: post.status, scheduledAt: post.scheduledAt } });
    const { item, closedApprovals } = await setBlogStatus(post.id, change, actorOf(ctx));
    const what = item.status === "SCHEDULED" ? `"${item.title}" scheduled for ${whenText(item.scheduledAt)}.` : `"${item.title}" is now published at /blog/${item.slug}.`;
    return {
      summary: `${what}${closedApprovals ? ` Closed ${closedApprovals} pending approval(s) for it.` : ""}`,
      data: { kind: "summary", item: { id: item.id, slug: item.slug, title: item.title, status: item.status } },
      link: item.status === "SCHEDULED" ? "/admin/blog" : `/blog/${item.slug}`,
    };
  },

  async blog_archive(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", "slug", "reason"]);
    const post = await resolveBlogPost(argText(args, "id") ?? argText(args, "slug"));
    if (post.status === "ARCHIVED") throw new Error(`"${post.title}" is already archived`);
    if (ctx.dryRun) return preflightPassed({ target: { label: post.title, href: "/admin/blog" }, before: { status: post.status } });
    const { closedApprovals } = await setBlogStatus(post.id, { status: "ARCHIVED" }, actorOf(ctx));
    const reason = argText(args, "reason");
    return {
      summary: `Archived "${post.title}" (was ${post.status}${reason ? `; reason: ${reason}` : ""}). It is hidden from the site but kept with its ${post.version} version(s) — it can be restored any time by setting it back to draft.${closedApprovals ? ` Closed ${closedApprovals} pending approval(s).` : ""}`,
      link: "/admin/blog",
    };
  },

  // ---- Writes: news (services/content — same rules as PATCH /api/admin/news/[id]) ----
  async news_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", "slug", "newSlug", ...NEWS_EDIT_FIELDS, "status"]);
    const article = await resolveNewsArticle(argText(args, "id") ?? argText(args, "slug"));
    const fields = editBody(args, NEWS_EDIT_FIELDS);
    const status = statusArg(args, NEWS_STATUSES, ["PENDING"], "Here the status may only be PENDING (unpublish / restore from archive) — publishing and archiving are separate steps (\"Publish news entry\", \"Archive news entry\")");
    if (Object.keys(fields).length === 0 && !status) throw new Error("Nothing to update — pass at least one field");
    if (Object.keys(fields).length > 0) await checkNewsArticleUpdate(article.id, fields);
    if (ctx.dryRun) return preflightPassed({ target: { label: article.title, href: "/admin/news" }, before: article });
    const edit = Object.keys(fields).length > 0 ? await updateNewsArticle(article.id, fields, actorOf(ctx)) : null;
    const moved = status ? await setNewsStatus(article.id, status, actorOf(ctx)) : null;
    const item = moved?.item ?? edit!.item;
    return {
      summary: `News entry "${item.title}" (id ${item.id}, slug ${item.slug}) updated (${[...(edit?.fields ?? []), ...(moved?.changed ? ["status"] : [])].join(", ") || "no change"}). Status: ${item.status}.`,
      data: { kind: "summary", item: { id: item.id, slug: item.slug, title: item.title, status: item.status } },
      link: "/admin/news",
    };
  },

  async news_publish(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", "slug"]);
    const article = await resolveNewsArticle(argText(args, "id") ?? argText(args, "slug"));
    if (article.status === "PUBLISHED") throw new Error(`"${article.title}" is already published`);
    if (ctx.dryRun) return preflightPassed({ target: { label: article.title, href: "/admin/news" }, before: { status: article.status } });
    const { item, closedApprovals } = await setNewsStatus(article.id, "PUBLISHED", actorOf(ctx));
    return {
      summary: `News entry "${item.title}" is now published at /news/${item.slug} (source: ${item.publisher}).${closedApprovals ? ` Closed ${closedApprovals} pending approval(s).` : ""}`,
      link: `/news/${item.slug}`,
    };
  },

  async news_archive(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", "slug", "reason"]);
    const article = await resolveNewsArticle(argText(args, "id") ?? argText(args, "slug"));
    if (article.status === "ARCHIVED") throw new Error(`"${article.title}" is already archived`);
    if (ctx.dryRun) return preflightPassed({ target: { label: article.title, href: "/admin/news" }, before: { status: article.status } });
    const { closedApprovals } = await setNewsStatus(article.id, "ARCHIVED", actorOf(ctx));
    const reason = argText(args, "reason");
    return {
      summary: `Archived news entry "${article.title}" (was ${article.status}${reason ? `; reason: ${reason}` : ""}). It is hidden but kept — it can be restored by setting it back to pending.${closedApprovals ? ` Closed ${closedApprovals} pending approval(s).` : ""}`,
      link: "/admin/news",
    };
  },
};