/**
 * [INPUT]: depends on request-deduped cached blog lookup and cached related areas and posts
 * [OUTPUT]: blog detail page and metadata with deferred view counting
 * [POS]: public blog detail; shares one cached post read between metadata and page
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { recordBlogPostView } from "@/lib/services/view-counter";
import { formatDate, parseList } from "@/lib/core/format";
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  Clock3,
  ExternalLink,
  User,
} from "lucide-react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ArticleCard } from "../_components/article-card";
import { extractHeadings, ArticleMarkdown } from "./_components/markdown";
import { TableOfContents } from "./_components/toc";
import { ShareButtons } from "./_components/share-buttons";

const getBlogPost = cache(
  cachedPublicQuery(
    (slug: string) => db.blogPost.findFirst({ where: { slug, status: "PUBLISHED" } }),
    ["public-blog-detail"],
    { revalidate: 120, tags: [PUBLIC_CACHE_TAGS.content] },
  ),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogPost(slug);
  if (!post) return { title: "Article not found" };
  const title = post.seoTitle || post.title;
  const description = post.seoDescription || post.excerpt.slice(0, 155);
  return {
    title,
    description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title,
      description,
      publishedTime: post.publishedAt?.toISOString(),
      modifiedTime: post.updatedAt.toISOString(),
      authors: [post.author],
      images: post.cover ? [post.cover] : undefined,
    },
  };
}

const getBlogRelated = cachedPublicQuery(
  async (postId: string, category: string, areaSlugs: string[]) => {
    const [areas, related] = await Promise.all([
      areaSlugs.length
        ? db.area.findMany({ where: { slug: { in: areaSlugs } }, select: { slug: true, name: true } })
        : Promise.resolve([]),
      db.blogPost.findMany({
        where: { status: "PUBLISHED", category, id: { not: postId } },
        orderBy: [{ publishedAt: "desc" }],
        take: 3,
      }),
    ]);
    return { areas, related };
  },
  ["public-blog-detail-related"],
  { revalidate: 120, tags: [PUBLIC_CACHE_TAGS.content, PUBLIC_CACHE_TAGS.areas] },
);

export default async function BlogDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getBlogPost(slug);
  if (!post || post.status !== "PUBLISHED") notFound();

  // Fire-and-forget view counter (shown to admins only, never on the public site)
  after(() => recordBlogPostView(post.id));

  const headings = extractHeadings(post.content);
  const tocItems = headings.filter((heading) => heading.text);
  const references = parseList<{ label: string; url: string }>(post.references);
  const areaSlugs = parseList<string>(post.relatedAreas);
  const { areas, related } = await getBlogRelated(post.id, post.category, areaSlugs);

  const showUpdated =
    post.publishedAt && post.updatedAt.getTime() - post.publishedAt.getTime() > 24 * 60 * 60 * 1000;

  return (
    <article className="mx-auto max-w-7xl px-4 py-8 lg:px-8 lg:py-10">
      <div className="mx-auto max-w-3xl">
        <Breadcrumbs items={[{ label: "Blog", href: "/blog" }, { label: post.category }]} className="mb-6" />
      </div>

      <div className={tocItems.length >= 2 ? "xl:grid xl:grid-cols-[minmax(0,1fr)_220px] xl:gap-10" : ""}>
        <div className="mx-auto min-w-0 max-w-3xl">
          {/* Header */}
          <header className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/blog?category=${encodeURIComponent(post.category)}`}
                className="inline-flex min-h-9 items-center rounded-full border border-charcoal bg-charcoal px-3.5 text-xs font-medium text-white transition-colors hover:bg-charcoal-light"
              >
                {post.category}
              </Link>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{post.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <User className="h-4 w-4 text-bronze" />
                {post.author}
              </span>
              {post.publishedAt && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" />
                  <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>
                </span>
              )}
              {showUpdated && (
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="h-4 w-4 text-emerald-700" />
                  Updated {formatDate(post.updatedAt)}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Clock3 className="h-4 w-4" />
                {post.readingMinutes ?? 3} min read
              </span>
            </div>
          </header>

          {/* Cover */}
          {post.cover && (
            <div className="relative mt-7 aspect-video w-full overflow-hidden rounded-lg border bg-muted">
              <Image
                src={post.cover}
                alt={post.title}
                fill
                priority
                sizes="(max-width: 1280px) 100vw, 730px"
                className="object-cover"
              />
            </div>
          )}

          {/* Body with TOC */}
          <div className="mt-8">
            <ArticleMarkdown content={post.content} headings={headings} />
          </div>

          {/* References */}
          {references.length > 0 && (
            <section className="mt-10 rounded-lg border bg-card p-5 shadow-sm" aria-label="References">
              <h2 className="font-serif text-base font-semibold text-foreground">References</h2>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
                {references.map((reference, index) => (
                  <li key={`${reference.url}-${index}`} className="pl-1">
                    <a
                      href={reference.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1 font-medium text-bronze-dark underline-offset-2 hover:underline"
                    >
                      {reference.label}
                      <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Related areas */}
          {areas.length > 0 && (
            <section className="mt-8" aria-label="Related areas">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Related areas</p>
              <div className="flex flex-wrap gap-2">
                {areas.map((area) => (
                  <Link
                    key={area.slug}
                    href={`/areas/${area.slug}`}
                    className="inline-flex min-h-9 items-center rounded-full border bg-card px-3.5 text-sm font-medium text-foreground transition-colors hover:border-bronze hover:text-bronze-dark"
                  >
                    {area.name}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Share */}
          <div className="mt-8 border-t pt-6">
            <ShareButtons title={post.title} />
          </div>

          {/* Author card */}
          <aside className="mt-8 rounded-lg border bg-card p-5 shadow-sm" aria-label="About the author">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-bronze-100 font-serif text-lg font-semibold text-bronze-dark">
                {post.author.charAt(0)}
              </div>
              <div>
                <p className="font-serif text-base font-semibold text-foreground">{post.author}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Editorial team — researched &amp; fact-checked. Every article passes source attribution and
                  editorial review before it is published.
                </p>
              </div>
            </div>
          </aside>

          {/* Back link */}
          <div className="mt-8">
            <Link
              href="/blog"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:min-h-9"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Blog &amp; Knowledge Hub
            </Link>
          </div>
        </div>

        {/* Sticky TOC aside (xl+) */}
        {tocItems.length >= 2 && (
          <aside className="hidden self-start xl:sticky xl:top-24 xl:block" aria-label="Article contents">
            <TableOfContents items={tocItems} />
            <div className="mt-4 rounded-lg border bg-bronze-50 p-4">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-bronze-dark">
                <BookOpen className="h-3.5 w-3.5" />
                Fact-checked
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-bronze-dark/90">
                Figures in this article carry references to primary sources at the bottom of the page.
              </p>
            </div>
          </aside>
        )}
      </div>

      {/* Related articles */}
      {related.length > 0 && (
        <section className="mx-auto mt-12 max-w-5xl border-t pt-10" aria-label="Related articles">
          <h2 className="mb-6 font-serif text-xl font-semibold tracking-tight sm:text-2xl">
            More in {post.category}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <ArticleCard key={item.id} item={item} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
