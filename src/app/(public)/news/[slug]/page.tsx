/**
 * [INPUT]: depends on request-deduped cached news lookup and cached related areas
 * [OUTPUT]: news detail page and metadata
 * [POS]: public news detail; shares one cached article read between metadata and page
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { formatDate, labelize, parseList } from "@/lib/core/format";
import { ArrowLeft, BadgeCheck, CalendarDays, ExternalLink, Newspaper } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { newsCategoryLabel } from "../_components/category-chips";
import { ShareButtons } from "../../blog/[slug]/_components/share-buttons";

const getNewsArticle = cache(
  cachedPublicQuery(
    (slug: string) => db.newsArticle.findFirst({ where: { slug, status: "PUBLISHED" } }),
    ["public-news-detail"],
    { revalidate: 120, tags: [PUBLIC_CACHE_TAGS.content] },
  ),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getNewsArticle(slug);
  if (!article) return { title: "Article not found" };
  return {
    title: article.title,
    description: article.summary.slice(0, 155),
    alternates: { canonical: `/news/${article.slug}` },
    openGraph: {
      type: "article",
      title: article.title,
      description: article.summary.slice(0, 155),
      publishedTime: article.publishedAt.toISOString(),
      images: article.cover ? [article.cover] : undefined,
    },
  };
}

const getNewsRelatedAreas = cachedPublicQuery(
  (areaSlugs: string[]) =>
    areaSlugs.length
      ? db.area.findMany({ where: { slug: { in: areaSlugs } }, select: { slug: true, name: true } })
      : Promise.resolve([]),
  ["public-news-related-areas"],
  { revalidate: 120, tags: [PUBLIC_CACHE_TAGS.content, PUBLIC_CACHE_TAGS.areas] },
);

export default async function NewsDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = await getNewsArticle(slug);
  if (!article || article.status !== "PUBLISHED") notFound();

  const areaSlugs = parseList<string>(article.relatedAreas);
  const areas = await getNewsRelatedAreas(areaSlugs);
  const relatedCategories = parseList<string>(article.relatedCategories);

  return (
    <article className="mx-auto max-w-7xl px-4 py-8 lg:px-8 lg:py-10">
      <Breadcrumbs
        items={[{ label: "News", href: "/news" }, { label: newsCategoryLabel(article.category) }]}
        className="mb-6"
      />

      <div className="mx-auto max-w-3xl">
        {/* Header */}
        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="border-transparent bg-charcoal text-white">{newsCategoryLabel(article.category)}</Badge>
            {article.aiSummary && (
              <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">
                AI summary
              </Badge>
            )}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{article.title}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <a
              href={article.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-foreground underline-offset-2 hover:text-bronze-dark hover:underline"
            >
              <Newspaper className="h-4 w-4 text-bronze" />
              {article.publisher}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4" />
              <time dateTime={article.publishedAt.toISOString()}>{formatDate(article.publishedAt)}</time>
            </span>
            {article.verifiedAt && (
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <BadgeCheck className="h-4 w-4" />
                Verified {formatDate(article.verifiedAt)}
              </span>
            )}
          </div>
        </header>

        {/* Cover */}
        {article.cover && (
          <div className="relative mt-7 aspect-video w-full overflow-hidden rounded-lg border bg-muted">
            <Image
              src={article.cover}
              alt={article.title}
              fill
              priority
              sizes="(max-width: 768px) 100vw, 768px"
              className="object-cover"
            />
          </div>
        )}

        {/* Lead summary */}
        <p className="mt-7 text-base leading-relaxed text-foreground sm:text-lg sm:leading-relaxed">
          {article.summary}
        </p>

        {/* Body */}
        {article.content && (
          <div className="mt-6 space-y-4 text-sm leading-relaxed text-foreground/90 [&_strong]:font-semibold">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ p: ({ children }) => <p className="leading-7">{children}</p> }}>
              {article.content}
            </ReactMarkdown>
          </div>
        )}

        {/* Primary CTA */}
        <div className="mt-8">
          <Button asChild className="min-h-11 sm:min-h-10">
            <a href={article.sourceUrl} target="_blank" rel="noopener noreferrer">
              Read the original report
              <ExternalLink className="h-4 w-4" />
            </a>
          </Button>
        </div>

        {/* Related areas + categories */}
        {(areas.length > 0 || relatedCategories.length > 0) && (
          <div className="mt-8 space-y-4 rounded-lg border bg-card p-5 shadow-sm">
            {areas.length > 0 && (
              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Related areas</p>
                <div className="flex flex-wrap gap-2">
                  {areas.map((area) => (
                    <Link
                      key={area.slug}
                      href={`/areas/${area.slug}`}
                      className="inline-flex min-h-9 items-center rounded-full border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:border-bronze hover:text-bronze-dark"
                    >
                      {area.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {relatedCategories.length > 0 && (
              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Related property categories
                </p>
                <div className="flex flex-wrap gap-2">
                  {relatedCategories.map((category) => (
                    <Badge key={category} variant="outline">
                      {labelize(category)}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Share row */}
        <div className="mt-8 border-t pt-6">
          <ShareButtons title={article.title} />
        </div>

        {/* Source attribution card */}
        <aside className="mt-8 rounded-lg border bg-bronze-50 p-5" aria-label="Source and attribution">
          <h2 className="font-serif text-base font-semibold text-foreground">Source &amp; attribution</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-muted-foreground">Publisher</dt>
              <dd className="font-medium text-foreground">{article.publisher}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-muted-foreground">Original</dt>
              <dd>
                <a
                  href={article.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-bronze-dark underline-offset-2 hover:underline"
                >
                  {article.sourceUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 text-muted-foreground">Retrieval</dt>
              <dd className="text-muted-foreground">
                Retrieved by the PropertyZentra research pipeline
                {article.verifiedAt ? ` and verified on ${formatDate(article.verifiedAt)}` : ""}
                {". "}
                PropertyZentra does not republish full articles — summaries link to the original publisher.
              </dd>
            </div>
          </dl>
        </aside>

        {/* Back link */}
        <div className="mt-8">
          <Link
            href="/news"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:min-h-9"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Property News
          </Link>
        </div>
      </div>
    </article>
  );
}
