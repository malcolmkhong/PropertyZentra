import { Suspense } from "react";
import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { HeroSection } from "./_components/home/hero-section";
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

export default async function HomePage() {
  const [heroImage, heroImageSecondary, activeListings, areaCount, txCount, searchAreas] = await Promise.all([
    db.setting.findUnique({ where: { key: "heroImage" } }),
    db.setting.findUnique({ where: { key: "heroImageSecondary" } }),
    db.property.count({ where: { status: "ACTIVE" } }),
    db.area.count(),
    db.transaction.count(),
    db.area.findMany({ select: { slug: true, name: true, state: true }, orderBy: { name: "asc" } }),
  ]);

  const heroUrl = heroImage?.value || "";
  const heroSecondaryUrl = heroImageSecondary?.value || "";
  const heroStats = [
    { label: "Active listings", value: activeListings },
    { label: "Areas covered", value: areaCount },
    { label: "Transactions on record", value: txCount },
  ];

  return (
    <div className="flex w-full flex-col">
      {/* 1. Hero */}
      <HeroSection heroUrl={heroUrl} searchAreas={searchAreas} heroStats={heroStats} />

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
      <CtaBand image={heroSecondaryUrl} />
    </div>
  );
}
