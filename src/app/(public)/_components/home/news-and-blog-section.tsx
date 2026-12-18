/**
 * [INPUT]: depends on cached published news and blog queries
 * [OUTPUT]: NewsAndBlogSection and its fallback
 * [POS]: homepage editorial section; reads the tagged content cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** Homepage "Property news" + "Knowledge hub" two-column section (server), its rows and Suspense fallback. */
import Link from "next/link";
import Image from "next/image";
import type { BlogPost, NewsArticle } from "@prisma/client";
import { ArrowRight, BookOpen, Newspaper } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate, labelize } from "@/lib/core/format";

const getHomeNewsAndBlog = cachedPublicQuery(
  async () => {
    const [news, posts] = await Promise.all([
      db.newsArticle.findMany({
        where: { status: "PUBLISHED" },
        orderBy: { publishedAt: "desc" },
        take: 3,
      }),
      db.blogPost.findMany({
        where: { status: "PUBLISHED" },
        orderBy: { publishedAt: "desc" },
        take: 3,
      }),
    ]);
    return { news, posts };
  },
  ["public-home-content"],
  { revalidate: 120, tags: [PUBLIC_CACHE_TAGS.content] },
);

export async function NewsAndBlogSection() {
  const { news, posts } = await getHomeNewsAndBlog();

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" aria-label="Latest news and articles">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        <div>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Property news</h2>
            <Link
              href="/news"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-sm text-sm font-medium text-bronze-dark hover:underline sm:min-h-0"
            >
              All news
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {news.length > 0 ? (
            <div className="space-y-3">
              {news.map((article) => (
                <NewsRow key={article.id} article={article} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Newspaper}
              title="No news yet"
              description="Published property news from Malaysian sources will appear here."
              action={
                <Button asChild size="sm">
                  <Link href="/news">Go to news</Link>
                </Button>
              }
            />
          )}
        </div>

        <div>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">From the knowledge hub</h2>
            <Link
              href="/blog"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-sm text-sm font-medium text-bronze-dark hover:underline sm:min-h-0"
            >
              All articles
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {posts.length > 0 ? (
            <div className="space-y-3">
              {posts.map((post) => (
                <BlogRow key={post.id} post={post} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="No articles yet"
              description="Buying guides and market explainers will appear here."
              action={
                <Button asChild size="sm">
                  <Link href="/blog">Go to the blog</Link>
                </Button>
              }
            />
          )}
        </div>
      </div>
    </section>
  );
}

function NewsRow({ article }: { article: NewsArticle }) {
  return (
    <Link
      href={`/news/${article.slug}`}
      className="group block rounded-lg border bg-card p-4 shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">
          {labelize(article.category)}
        </Badge>
        <span className="max-w-[220px] truncate">{article.publisher}</span>
        <span aria-hidden="true" className="text-border">|</span>
        <time dateTime={article.publishedAt.toISOString()}>{formatDate(article.publishedAt)}</time>
      </div>
      <h3 className="mt-2 line-clamp-2 text-sm font-medium leading-snug transition-colors group-hover:text-bronze-dark">
        {article.title}
      </h3>
      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{article.summary}</p>
    </Link>
  );
}

function BlogRow({ post }: { post: BlogPost }) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group flex gap-4 rounded-lg border bg-card p-3 shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-md bg-muted">
        {post.cover ? (
          <Image
            src={post.cover}
            alt={post.title}
            fill
            sizes="112px"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <BookOpen className="h-5 w-5 text-muted-foreground/50" aria-hidden="true" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 py-0.5">
        <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">
          {post.category}
        </Badge>
        <h3 className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug transition-colors group-hover:text-bronze-dark">
          {post.title}
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {post.readingMinutes ? `${post.readingMinutes} min read` : "Article"}
        </p>
      </div>
    </Link>
  );
}

export function NewsFallback() {
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" aria-hidden="true">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        {[0, 1].map((col) => (
          <div key={col} className="space-y-3">
            <Skeleton className="mb-4 h-7 w-52" />
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full rounded-lg" />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
