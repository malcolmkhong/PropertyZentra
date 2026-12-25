/**
 * [INPUT]: depends on Prisma BlogPost/NewsArticle, audit logging and public cache invalidation
 * [OUTPUT]: blog and news validation/create/update/status services
 * [POS]: content write service; invalidates the public content cache after mutations
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/**
 * Blog and news rules — create, edit and status changes, shared by /api/admin/blog(/[id]),
 * /api/admin/news(/[id]) and the AI content tools, so an article is validated the same way
 * whoever writes it.
 *
 * - Choice fields (status, news category) take the stored code or an everyday word and are
 *   refused with the valid list otherwise; "false" means false.
 * - Optional fields (cover, SEO title / description, news content) are cleared with null / "".
 * - Status changes are separate functions (setBlogStatus / setNewsStatus) so publishing and
 *   archiving keep their own permission for the AI; the admin screens call both in one PATCH.
 * - Scheduling needs a date in the future; publishing needs excerpt, content and category.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { closePendingApprovals } from "@/lib/approvals/approvals";
import { invalidChoiceMessage, matchChoice, slugify, textOrNull, uniqueSlug } from "@/lib/property/server/listing-fields";
import { ServiceError, parseChoice, parseFlag, toStringList } from "./service-utils";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

export const BLOG_STATUSES = ["DRAFT", "IN_REVIEW", "APPROVED", "SCHEDULED", "PUBLISHED", "ARCHIVED"];
export const NEWS_STATUSES = ["PENDING", "PUBLISHED", "ARCHIVED"];
export const NEWS_CATEGORIES = ["MARKET", "POLICY", "FINANCING", "INFRASTRUCTURE", "INDUSTRY", "LEGAL"];

/** Fields a blog / news edit accepts (status goes through setBlogStatus / setNewsStatus). */
export const BLOG_EDIT_FIELDS = ["title", "slug", "excerpt", "content", "category", "cover", "author", "seoTitle", "seoDescription", "tags", "references", "relatedAreas"] as const;
export const NEWS_EDIT_FIELDS = ["title", "slug", "publisher", "summary", "content", "cover", "sourceUrl", "category", "aiSummary", "relatedAreas", "relatedCategories"] as const;

const BLOG_STATUS_WORDS: Record<string, string> = { REVIEW: "IN_REVIEW", PUBLISH: "PUBLISHED", LIVE: "PUBLISHED", ARCHIVE: "ARCHIVED", SCHEDULE: "SCHEDULED", APPROVE: "APPROVED" };
const NEWS_STATUS_WORDS: Record<string, string> = { PUBLISH: "PUBLISHED", LIVE: "PUBLISHED", ARCHIVE: "ARCHIVED", DRAFT: "PENDING", UNPUBLISHED: "PENDING" };

/** A refused write; message is safe to show, status is the HTTP status the routes answer with. */
export class ContentError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:content" }); }
}

/** Who writes — recorded in the audit row ("ai_chat" when the AI assistant acted). */
export type ContentActor = { id?: string; name: string; via?: "ai_chat" };

type Body = Record<string, unknown>;

const has = (body: Body, key: string) => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
const actorMeta = (actor: ContentActor) => ({ by: actor.name, ...(actor.id ? { adminId: actor.id } : {}), ...(actor.via ? { via: actor.via } : {}) });
const editorName = (actor: ContentActor) => (actor.via === "ai_chat" ? `${actor.name} (AI assistant)` : actor.name);

/** Run a shared parser and report its refusal as a ContentError. */
function checked<T>(parse: () => T): T {
  try {
    return parse();
  } catch (e) {
    throw new ContentError(e instanceof Error ? e.message : "Invalid value");
  }
}

/** Slug of a blog post / news article: the shared slugify rule, or "post" / "news" when that is empty. */
export function contentSlug(s: string, fallback: "post" | "news"): string {
  return slugify(s) || fallback;
}

/** Blog references: lines (or array items) "label | url". */
export function parseReferenceRows(v: unknown): { label: string; url: string }[] {
  const rows: { label: string; url: string }[] = [];
  const push = (line: string) => {
    const [label, url] = line.split("|").map((s) => s.trim());
    if (url) rows.push({ label: label || "Reference", url });
    else if (label) rows.push({ label, url: "" });
  };
  if (Array.isArray(v)) v.map((x) => String(x)).forEach(push);
  else if (typeof v === "string") v.split("\n").map((l) => l.trim()).filter(Boolean).forEach(push);
  return rows;
}

export function readingMinutesOf(content: string): number {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function toDateOrNull(v: unknown): Date | null {
  if (!v) return null;
  const date = new Date(String(v));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** slug, slug-2, slug-3 … skipping the record being edited. */
export function uniqueContentSlug(kind: "blog" | "news", base: string, excludeId?: string): Promise<string> {
  return uniqueSlug(base, base, async (slug) => {
    const found = kind === "blog"
      ? await db.blogPost.findUnique({ where: { slug }, select: { id: true } })
      : await db.newsArticle.findUnique({ where: { slug }, select: { id: true } });
    return !!found && found.id !== excludeId;
  });
}

/** Optional choice: empty → fallback; unknown → ContentError listing the valid codes. */
export function contentChoice(raw: unknown, allowed: string[], label: string, fallback: string): string {
  if (raw === null || raw === undefined || String(raw).trim() === "") return fallback;
  const hit = matchChoice(raw, allowed);
  if (!hit) throw new ContentError(invalidChoiceMessage(label, raw, allowed));
  return hit;
}

/** A schedule date: valid and in the future. */
function futureDate(raw: unknown): Date {
  const date = toDateOrNull(raw);
  if (!date) throw new ContentError("A valid schedule date (scheduledAt) is required for scheduled posts");
  if (date.getTime() <= Date.now()) throw new ContentError("The schedule date must be in the future — publish now instead, or pick a later time");
  return date;
}

/** Required text (trimmed); an empty value is refused. */
function required(body: Body, key: string, label: string): string {
  const v = typeof body[key] === "string" ? (body[key] as string).trim() : "";
  if (!v) throw new ContentError(`${label} cannot be empty`);
  return v;
}

// ---------------------------------------------------------------- blog

/** POST /api/admin/blog rules, checked without writing (also the AI preflight). */
export function checkBlogPostInput(body: Body): { status: string; scheduledAt: Date | null } {
  const missing = ["title", "excerpt", "content", "category"].filter((k) => !String(body[k] ?? "").trim());
  if (missing.length) throw new ContentError(`Missing required fields: ${missing.join(", ")}`);
  const status = checked(() => parseChoice(body.status, BLOG_STATUSES, "status", BLOG_STATUS_WORDS)) ?? "DRAFT";
  return { status, scheduledAt: status === "SCHEDULED" ? futureDate(body.scheduledAt) : null };
}

/** POST /api/admin/blog rules: title, excerpt, content and category required; SCHEDULED needs a future scheduledAt. */
export async function createBlogPost(body: Body, actor: ContentActor) {
  const { status, scheduledAt } = checkBlogPostInput(body);
  const title = String(body.title).trim();
  const content = String(body.content);
  const post = await db.blogPost.create({
    data: {
      slug: await uniqueContentSlug("blog", contentSlug(String(body.slug ?? "") || title, "post")),
      title,
      excerpt: String(body.excerpt).trim(),
      content,
      cover: textOrNull(body.cover),
      category: String(body.category).trim(),
      tags: JSON.stringify(toStringList(body.tags)),
      author: String(body.author ?? "").trim() || "PropertyZentra Editorial",
      status,
      scheduledAt,
      version: 1,
      seoTitle: textOrNull(body.seoTitle),
      seoDescription: textOrNull(body.seoDescription),
      readingMinutes: readingMinutesOf(content),
      references: JSON.stringify(parseReferenceRows(body.references)),
      relatedAreas: JSON.stringify(toStringList(body.relatedAreas)),
      publishedAt: status === "PUBLISHED" ? new Date() : null,
    },
  });
  await auditLog({ source: "admin", action: "blog_create", message: `Blog post created: ${post.title} (${post.slug})`, meta: { id: post.id, slug: post.slug, status: post.status, ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
  return post;
}

async function findBlogPost(id: string) {
  const post = await db.blogPost.findUnique({ where: { id } });
  if (!post) throw new ContentError("Blog post not found", 404);
  return post;
}

/** The field changes of a blog edit, validated; nothing is written. */
async function blogChanges(post: Prisma.BlogPostGetPayload<object>, body: Body): Promise<Prisma.BlogPostUpdateInput> {
  const data: Prisma.BlogPostUpdateInput = {};
  if (has(body, "title")) data.title = required(body, "title", "Title");
  if (has(body, "excerpt")) data.excerpt = required(body, "excerpt", "Excerpt");
  if (has(body, "category")) data.category = required(body, "category", "Category");
  if (has(body, "content")) {
    if (typeof body.content !== "string" || !body.content.trim()) throw new ContentError("Content cannot be empty");
    data.content = body.content; // stored untrimmed (markdown)
  }
  if (has(body, "author")) data.author = textOrNull(body.author) ?? "PropertyZentra Editorial";
  if (has(body, "slug") && textOrNull(body.slug) && contentSlug(String(body.slug), "post") !== post.slug) {
    data.slug = await uniqueContentSlug("blog", contentSlug(String(body.slug), "post"), post.id);
  }
  for (const k of ["cover", "seoTitle", "seoDescription"] as const) if (has(body, k)) data[k] = textOrNull(body[k]);
  if (has(body, "tags")) data.tags = JSON.stringify(toStringList(body.tags));
  if (has(body, "relatedAreas")) data.relatedAreas = JSON.stringify(toStringList(body.relatedAreas));
  if (has(body, "references")) data.references = JSON.stringify(parseReferenceRows(body.references));
  return data;
}

/** Check a blog edit without writing (AI preflight). Returns the post as stored. */
export async function checkBlogPostUpdate(id: string, body: Body) {
  const post = await findBlogPost(id);
  const data = await blogChanges(post, body);
  if (Object.keys(data).length === 0) throw new ContentError("Nothing to update — pass at least one field");
  return post;
}

/**
 * Edit a post's fields (no status). A title or content change archives the previous revision
 * (ArticleVersion) and bumps the version, in one transaction.
 */
export async function updateBlogPost(id: string, body: Body, actor: ContentActor) {
  const post = await findBlogPost(id);
  const data = await blogChanges(post, body);
  const fields = Object.keys(data);
  if (fields.length === 0) throw new ContentError("Nothing to update — pass at least one field");
  const contentChanged = typeof data.content === "string" && data.content !== post.content;
  const titleChanged = typeof data.title === "string" && data.title !== post.title;
  const versioned = contentChanged || titleChanged;
  if (versioned) data.version = post.version + 1;
  if (contentChanged) data.readingMinutes = readingMinutesOf(String(data.content));
  const updated = await db.$transaction(async (tx) => {
    if (versioned) {
      await tx.articleVersion.create({ data: { postId: post.id, version: post.version, title: post.title, content: post.content, editedBy: editorName(actor) } });
    }
    return tx.blogPost.update({ where: { id }, data });
  });
  await auditLog({
    source: "admin",
    action: "blog_edit",
    message: versioned ? `Blog post "${updated.title}" edited — previous revision archived as v${post.version}` : `Blog post "${post.title}" metadata updated`,
    meta: { id, ...(versioned ? { newVersion: updated.version } : { fields }), ...actorMeta(actor) },
  });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
  return { item: updated, previous: post, fields, versioned };
}

export type BlogStatusChange = { status: unknown; scheduledAt?: unknown; publishedAt?: unknown };

/** Check a status change without writing. Returns the post, the parsed status and the data to store (null = nothing changes). */
export async function checkBlogStatus(id: string, input: BlogStatusChange) {
  const post = await findBlogPost(id);
  const status = checked(() => parseChoice(input.status, BLOG_STATUSES, "status", BLOG_STATUS_WORDS));
  if (!status) throw new ContentError(`status is required — use one of: ${BLOG_STATUSES.join(", ")}`);
  const data: Prisma.BlogPostUpdateInput = {};
  if (status === "SCHEDULED") {
    const requested = input.scheduledAt !== undefined && input.scheduledAt !== null && input.scheduledAt !== "";
    const scheduledAt = requested ? futureDate(input.scheduledAt) : futureDate(post.scheduledAt);
    if (post.status !== "SCHEDULED" || post.scheduledAt?.getTime() !== scheduledAt.getTime()) data.scheduledAt = scheduledAt;
  }
  if (status === "PUBLISHED") {
    if (!post.excerpt.trim() || !post.content.trim() || !post.category.trim()) throw new ContentError(`"${post.title}" is missing its excerpt, content or category — complete the post first`);
    const explicit = toDateOrNull(input.publishedAt);
    if (explicit) data.publishedAt = explicit; // "Publish now" refreshes the date
    else if (!post.publishedAt) data.publishedAt = new Date();
  }
  // the editor sends scheduledAt: null when a post is no longer scheduled
  if (status !== "SCHEDULED" && input.scheduledAt === null && post.scheduledAt) data.scheduledAt = null;
  if (status !== post.status) data.status = status;
  return { post, status, data: Object.keys(data).length > 0 ? data : null };
}

/**
 * Publish, schedule, archive or move a post back to draft / review. A direct publish or schedule
 * settles any pending Approval Center entry (approved); an archive rejects it.
 */
export async function setBlogStatus(id: string, input: BlogStatusChange, actor: ContentActor) {
  const { post, status, data } = await checkBlogStatus(id, input);
  if (!data) return { item: post, previous: post.status, changed: false, closedApprovals: 0 };
  const updated = await db.blogPost.update({ where: { id }, data });
  let closedApprovals = 0;
  if (status !== post.status) {
    await auditLog({ source: "admin", action: "blog_status", message: `Blog post "${post.title}" status: ${post.status} -> ${status}`, meta: { id, ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
  }
  const settled = status === "PUBLISHED" || status === "SCHEDULED" ? "APPROVED" : status === "ARCHIVED" ? "REJECTED" : null;
  if (settled) {
    closedApprovals = await closePendingApprovals("BLOG", id, settled, actor.name, `${status.toLowerCase()} directly by ${editorName(actor)}`);
  }
  return { item: updated, previous: post.status, changed: true, closedApprovals };
}

// ---------------------------------------------------------------- news

/** POST /api/admin/news rules, checked without writing (also the AI preflight). */
export function checkNewsArticleInput(body: Body): { status: string; category: string } {
  const missing = ["title", "publisher", "summary", "sourceUrl"].filter((k) => !String(body[k] ?? "").trim());
  if (missing.length) throw new ContentError(`Missing required fields: ${missing.join(", ")}`);
  if (!String(body.sourceUrl).trim().startsWith("https://")) throw new ContentError("sourceUrl must be a secure https URL");
  return {
    status: checked(() => parseChoice(body.status, NEWS_STATUSES, "status", NEWS_STATUS_WORDS)) ?? "PUBLISHED",
    category: checked(() => parseChoice(body.category, NEWS_CATEGORIES, "category")) ?? "MARKET",
  };
}

/** POST /api/admin/news rules: title, publisher, summary and an https sourceUrl required. */
export async function createNewsArticle(body: Body, actor: ContentActor) {
  const { status, category } = checkNewsArticleInput(body);
  const title = String(body.title).trim();
  const article = await db.newsArticle.create({
    data: {
      slug: await uniqueContentSlug("news", contentSlug(String(body.slug ?? "") || title, "news")),
      title,
      summary: String(body.summary).trim(),
      content: textOrNull(body.content),
      publisher: String(body.publisher).trim(),
      sourceUrl: String(body.sourceUrl).trim(),
      cover: textOrNull(body.cover),
      category,
      aiSummary: checked(() => parseFlag(body.aiSummary, "aiSummary")) ?? false,
      relatedAreas: JSON.stringify(toStringList(body.relatedAreas)),
      relatedCategories: JSON.stringify(toStringList(body.relatedCategories)),
      status,
      publishedAt: new Date(),
      verifiedAt: status === "PUBLISHED" ? new Date() : null,
    },
  });
  await auditLog({ source: "admin", action: "news_create", message: `News entry created: ${article.title} (${article.publisher})`, meta: { id: article.id, slug: article.slug, status: article.status, ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
  return article;
}

async function findNewsArticle(id: string) {
  const article = await db.newsArticle.findUnique({ where: { id } });
  if (!article) throw new ContentError("News entry not found", 404);
  return article;
}

async function newsChanges(article: Prisma.NewsArticleGetPayload<object>, body: Body): Promise<Prisma.NewsArticleUpdateInput> {
  const data: Prisma.NewsArticleUpdateInput = {};
  if (has(body, "title")) data.title = required(body, "title", "Title");
  if (has(body, "publisher")) data.publisher = required(body, "publisher", "Publisher");
  if (has(body, "summary")) data.summary = required(body, "summary", "Summary");
  if (has(body, "sourceUrl")) {
    const url = required(body, "sourceUrl", "Source URL");
    if (!url.startsWith("https://")) throw new ContentError("sourceUrl must be a secure https URL");
    data.sourceUrl = url;
  }
  if (has(body, "slug") && textOrNull(body.slug) && contentSlug(String(body.slug), "news") !== article.slug) {
    data.slug = await uniqueContentSlug("news", contentSlug(String(body.slug), "news"), article.id);
  }
  for (const k of ["content", "cover"] as const) if (has(body, k)) data[k] = textOrNull(body[k]);
  if (has(body, "category")) {
    const category = checked(() => parseChoice(body.category, NEWS_CATEGORIES, "category"));
    if (!category) throw new ContentError(`category cannot be empty — use one of: ${NEWS_CATEGORIES.join(", ")}`);
    data.category = category;
  }
  if (has(body, "aiSummary")) data.aiSummary = checked(() => parseFlag(body.aiSummary, "aiSummary")) ?? false;
  if (has(body, "relatedAreas")) data.relatedAreas = JSON.stringify(toStringList(body.relatedAreas));
  if (has(body, "relatedCategories")) data.relatedCategories = JSON.stringify(toStringList(body.relatedCategories));
  return data;
}

/** Check a news edit without writing (AI preflight). Returns the article as stored. */
export async function checkNewsArticleUpdate(id: string, body: Body) {
  const article = await findNewsArticle(id);
  if (Object.keys(await newsChanges(article, body)).length === 0) throw new ContentError("Nothing to update — pass at least one field");
  return article;
}

/** Edit a news entry's fields (no status). */
export async function updateNewsArticle(id: string, body: Body, actor: ContentActor) {
  const article = await findNewsArticle(id);
  const data = await newsChanges(article, body);
  const fields = Object.keys(data);
  if (fields.length === 0) throw new ContentError("Nothing to update — pass at least one field");
  const updated = await db.newsArticle.update({ where: { id }, data });
  await auditLog({ source: "admin", action: "news_edit", message: `News entry "${updated.title}" updated (metadata)`, meta: { id, fields, ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
  return { item: updated, previous: article, fields };
}

/** Check a news status change without writing. */
export async function checkNewsStatus(id: string, raw: unknown) {
  const article = await findNewsArticle(id);
  const status = checked(() => parseChoice(raw, NEWS_STATUSES, "status", NEWS_STATUS_WORDS));
  if (!status) throw new ContentError(`status is required — use one of: ${NEWS_STATUSES.join(", ")}`);
  return { article, status };
}

/** Publish (sets verifiedAt the first time), archive or move back to pending; settles pending approvals. */
export async function setNewsStatus(id: string, raw: unknown, actor: ContentActor) {
  const { article, status } = await checkNewsStatus(id, raw);
  if (status === article.status) return { item: article, previous: article.status, changed: false, closedApprovals: 0 };
  const updated = await db.newsArticle.update({
    where: { id },
    data: { status, ...(status === "PUBLISHED" && !article.verifiedAt ? { verifiedAt: new Date() } : {}) },
  });
  await auditLog({ source: "admin", action: "news_status", message: `News entry "${article.title}" status: ${article.status} -> ${status}`, meta: { id, ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
  const settled = status === "PUBLISHED" ? "APPROVED" : status === "ARCHIVED" ? "REJECTED" : null;
  const closedApprovals = settled ? await closePendingApprovals("NEWS", id, settled, actor.name, `${status.toLowerCase()} directly by ${editorName(actor)}`) : 0;
  return { item: updated, previous: article.status, changed: true, closedApprovals };
}
