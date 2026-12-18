/**
 * [INPUT]: depends on cached paginated blog list query and article components
 * [OUTPUT]: blog listing page with category and pagination
 * [POS]: public blog list; reads the tagged content cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { ArrowRight, BookOpen, GraduationCap } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/shared/pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { BlogCategoryChips, BLOG_CATEGORIES } from "./_components/category-chips";
import { ArticleCard } from "./_components/article-card";
import { FeaturedArticleCard } from "./_components/featured-article-card";
import type { PageSearchParams } from "@/components/public/search-params";

export const metadata: Metadata = {
  title: "Blog & Knowledge Hub",
  description:
    "Practical guides on Malaysian subsale buying, selling, financing, legal costs and area research — researched, fact-checked and published by the PropertyZentra editorial team.",
  alternates: { canonical: "/blog" },
};

const PAGE_SIZE = 9;
const ROADMAP_SLUG = "first-time-homebuyer-roadmap-malaysia";

const getBlogList = cachedPublicQuery(
  async (category: string | undefined, page: number) => {
    const listWhere = { status: "PUBLISHED", ...(category ? { category } : {}) };
    const [featured, total] = await Promise.all([
      category
        ? Promise.resolve(null)
        : db.blogPost.findFirst({ where: { status: "PUBLISHED" }, orderBy: [{ publishedAt: "desc" }] }),
      db.blogPost.count({ where: listWhere }),
    ]);
    const showFeatured = Boolean(featured) && !category && page === 1;
    const gridTotal = featured && !category ? total - 1 : total;
    const totalPages = Math.max(1, Math.ceil(gridTotal / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const gridItems = await db.blogPost.findMany({
      where: {
        ...listWhere,
        ...(featured && !category ? { id: { not: featured.id } } : {}),
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      skip: (safePage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });
    return { featured, total, showFeatured, gridTotal, totalPages, safePage, gridItems };
  },
  ["public-blog-list"],
  { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.content] },
);

export default async function BlogPage({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  const params = await searchParams;
  const rawCategory = typeof params.category === "string" ? params.category : undefined;
  const category = BLOG_CATEGORIES.includes(rawCategory as string) ? rawCategory : undefined;
  const page = Math.max(1, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1);

  const { featured, total, showFeatured, gridTotal, totalPages, safePage, gridItems } = await getBlogList(category, page);

  return (
    <>
      <PageHeader
        title="Blog & Knowledge Hub"
        description="Research-first guides for Malaysian subsale buyers and sellers — pricing, legal costs, financing, area deep-dives and maintenance know-how."
        crumbs={[{ label: "Blog" }]}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8 lg:py-10">
        <div className="mb-7">
          <BlogCategoryChips active={category} />
        </div>

        {total === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No articles found"
            description={
              category
                ? `Nothing published under "${category}" yet. Browse the other categories in the meantime.`
                : "The editorial team is preparing the next batch of guides. Check back soon."
            }
          />
        ) : (
          <div className="space-y-8">
            {showFeatured && featured && <FeaturedArticleCard item={featured} />}

            <div>
              <h2 className="sr-only">All articles</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {gridItems.map((item) => (
                  <ArticleCard key={item.id} item={item} />
                ))}
              </div>
            </div>

            {gridTotal > 0 && (
              <Pagination
                page={safePage}
                totalPages={totalPages}
                basePath="/blog"
                params={{ category }}
                className="border-t pt-6"
              />
            )}
          </div>
        )}

        {/* CTA band */}
        <div className="mt-10 flex flex-col gap-5 rounded-lg bg-charcoal p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-bronze sm:flex">
              <GraduationCap className="h-6 w-6 text-white" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold tracking-tight sm:text-xl">
                New to subsale? Start with the first-time buyer roadmap
              </h2>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/75">
                A step-by-step path from DSR check to keys handover — affordability, legal costs, financing and the
                full timeline in one guide.
              </p>
            </div>
          </div>
          <Link
            href={`/blog/${ROADMAP_SLUG}`}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md bg-bronze px-5 text-sm font-semibold text-white transition-colors hover:bg-bronze-dark sm:min-h-10"
          >
            Read the roadmap
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </>
  );
}
