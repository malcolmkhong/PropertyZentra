/**
 * [INPUT]: depends on cached public home stats/settings/areas from public-cache and homepage section components
 * [OUTPUT]: renders the homepage shell immediately and streams hero data plus sections through Suspense
 * [POS]: public home route; reads share one tagged cache entry invalidated by settings, listings, area and market writes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { HeroSection, HeroSectionFallback } from "./_components/home/hero-section";
import { FeaturedPropertiesSection, FeaturedFallback } from "./_components/home/featured-properties-section";
import { RecentAndReducedSection, TwoColumnFallback } from "./_components/home/recent-and-reduced-section";
import { PopularAreasSection, AreasFallback } from "./_components/home/popular-areas-section";
import { MarketSnapshotSection, MarketFallback } from "./_components/home/market-snapshot-section";
import { FeaturedProjectsSection, ProjectsFallback } from "./_components/home/featured-projects-section";
import { WhyPropertyZentraSection } from "./_components/home/why-propertyzentra-section";
import { NewsAndBlogSection, NewsFallback } from "./_components/home/news-and-blog-section";
import { CtaBand } from "./_components/home/cta-band";

export const metadata: Metadata = {
  // the root layout's default title; absolute, so the "%s | PropertyZentra" template does not repeat the name
  title: { absolute: "PropertyZentra — Malaysian Subsale Property Intelligence" },
  description:
    "Search verified Malaysian subsale listings, explore area market data and price trends, compare home loans and run the numbers before you buy.",
};

const getHomeHeroData = cache(cachedPublicQuery(
  async () => {
    const [heroImage, heroImageSecondary, activeListings, areaCount, txCount, searchAreas] = await Promise.all([
      db.setting.findUnique({ where: { key: "heroImage" } }),
      db.setting.findUnique({ where: { key: "heroImageSecondary" } }),
      db.property.count({ where: { status: "ACTIVE" } }),
      db.area.count(),
      db.transaction.count(),
      db.area.findMany({ select: { slug: true, name: true, state: true }, orderBy: { name: "asc" } }),
    ]);
    return {
      heroUrl: heroImage?.value || "",
      heroSecondaryUrl: heroImageSecondary?.value || "",
      heroStats: [
        { label: "Active listings", value: activeListings },
        { label: "Areas covered", value: areaCount },
        { label: "Transactions on record", value: txCount },
      ],
      searchAreas,
    };
  },
  ["public-home-hero"],
  {
    revalidate: 60,
    tags: [PUBLIC_CACHE_TAGS.settings, PUBLIC_CACHE_TAGS.properties, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.market],
  },
));

async function HomeHero() {
  const { heroUrl, searchAreas, heroStats } = await getHomeHeroData();
  return <HeroSection heroUrl={heroUrl} searchAreas={searchAreas} heroStats={heroStats} />;
}

async function HomeCta() {
  const { heroSecondaryUrl } = await getHomeHeroData();
  return <CtaBand image={heroSecondaryUrl} />;
}

export default function HomePage() {
  return (
    <div className="flex w-full flex-col">
      {/* 1. Hero — streamed so the shell reaches the browser before cached DB reads resolve */}
      <Suspense fallback={<HeroSectionFallback />}>
        <HomeHero />
      </Suspense>

      {/* 2. Featured properties */}
      <Suspense fallback={<FeaturedFallback />}>
        <FeaturedPropertiesSection />
      </Suspense>

      {/* 3. Recently added + price reductions */}
      <Suspense fallback={<TwoColumnFallback />}>
        <RecentAndReducedSection />
      </Suspense>

      {/* 4. Explore popular areas */}
      <Suspense fallback={<AreasFallback />}>
        <PopularAreasSection />
      </Suspense>

      {/* 5. Market snapshot */}
      <Suspense fallback={<MarketFallback />}>
        <MarketSnapshotSection />
      </Suspense>

      {/* 6. Featured projects */}
      <Suspense fallback={<ProjectsFallback />}>
        <FeaturedProjectsSection />
      </Suspense>

      {/* 7. Why PropertyZentra */}
      <WhyPropertyZentraSection />

      {/* 8. News + knowledge hub */}
      <Suspense fallback={<NewsFallback />}>
        <NewsAndBlogSection />
      </Suspense>

      {/* 9. CTA band */}
      <Suspense fallback={<div className="min-h-[220px] bg-charcoal" aria-hidden="true" />}>
        <HomeCta />
      </Suspense>
    </div>
  );
}
