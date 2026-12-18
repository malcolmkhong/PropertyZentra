/**
 * [INPUT]: depends on cached paginated news list query and news components
 * [OUTPUT]: news listing page with category and pagination
 * [POS]: public news list; reads the tagged content cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { Info, Newspaper } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Pagination } from "@/components/shared/pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { NewsCategoryChips, NEWS_CATEGORIES } from "./_components/category-chips";
import { NewsCard } from "./_components/news-card";
import { FeaturedNewsCard } from "./_components/featured-news-card";
import type { PageSearchParams } from "@/components/public/search-params";

export const metadata: Metadata = {
  title: "Property News",
  description:
    "Aggregated Malaysian property headlines with source attribution — market moves, policy changes, financing rates, infrastructure and legal updates.",
  alternates: { canonical: "/news" },
};

const PAGE_SIZE = 9;

const getNewsList = cachedPublicQuery(
  async (category: string | undefined, page: number) => {
    const listWhere = { status: "PUBLISHED", ...(category ? { category } : {}) };
    const [featured, total] = await Promise.all([
      category
        ? Promise.resolve(null)
        : db.newsArticle.findFirst({ where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" } }),
      db.newsArticle.count({ where: listWhere }),
    ]);
    const showFeatured = Boolean(featured) && !category && page === 1;
    const gridTotal = featured && !category ? total - 1 : total;
    const totalPages = Math.max(1, Math.ceil(gridTotal / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const gridItems = await db.newsArticle.findMany({
      where: {
        ...listWhere,
        ...(featured && !category ? { id: { not: featured.id } } : {}),
      },
      orderBy: [{ publishedAt: "desc" }],
      skip: (safePage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });
    return { featured, total, showFeatured, gridTotal, totalPages, safePage, gridItems };
  },
  ["public-news-list"],
  { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.content] },
);

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  const params = await searchParams;
  const rawCategory = typeof params.category === "string" ? params.category : undefined;
  const category = NEWS_CATEGORIES.some((c) => c.value === rawCategory) ? rawCategory : undefined;
  const page = Math.max(1, Number.parseInt(typeof params.page === "string" ? params.page : "1", 10) || 1);

  const { featured, total, showFeatured, gridTotal, totalPages, safePage, gridItems } = await getNewsList(category, page);

  return (
    <>
      <PageHeader
        title="Property News"
        description="Aggregated Malaysian property headlines with source attribution."
        crumbs={[{ label: "News" }]}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8 lg:py-10">
        <div className="mb-6 flex items-start gap-2.5 rounded-lg border border-bronze-100 bg-bronze-50 px-4 py-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-bronze-dark" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-bronze-dark">
            Summaries link to the original publisher. PropertyZentra does not republish full articles.
          </p>
        </div>

        <div className="mb-7">
          <NewsCategoryChips active={category} />
        </div>

        {total === 0 ? (
          <EmptyState
            icon={Newspaper}
            title="No news briefs found"
            description={
              category
                ? `No published briefs in the ${category.toLowerCase()} category yet. Check the other categories or come back soon.`
                : "The news pipeline is still researching. Published briefs will appear here."
            }
          />
        ) : (
          <div className="space-y-8">
            {showFeatured && featured && <FeaturedNewsCard item={featured} />}

            <div>
              <h2 className="sr-only">All news briefs</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {gridItems.map((item) => (
                  <NewsCard key={item.id} item={item} />
                ))}
              </div>
            </div>

            {gridTotal > 0 && (
              <Pagination
                page={safePage}
                totalPages={totalPages}
                basePath="/news"
                params={{ category }}
                className="border-t pt-6"
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}
