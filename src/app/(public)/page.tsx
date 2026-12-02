import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import type { Area, BlogPost, NewsArticle, Project, Property } from "@prisma/client";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  Box,
  Building2,
  Calculator,
  Home,
  Landmark,
  MapPin,
  Newspaper,
  Percent,
  Tag,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { db } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard, StatCardSkeleton } from "@/components/shared/stat-card";
import { PropertyCard, PropertyCardSkeleton } from "@/components/property/property-card";
import type { PropertyCardData } from "@/components/property/property-card";
import { cn } from "@/lib/utils";
import { formatRM, formatPsfShort, formatDate, parseList, labelize } from "@/lib/format";
import { HeroSearchBar } from "./_components/hero-search";
import { MarketTrendChart } from "./_components/market-trend-chart";
import type { MarketTrendPoint } from "./_components/market-trend-chart";

export const metadata: Metadata = {
  title: "RumahIQ — Malaysian Subsale Property Intelligence",
  description:
    "Search verified Malaysian subsale listings, explore area market data and price trends, compare home loans and run the numbers before you buy.",
};

// ---------- shared constants & helpers ----------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function periodLabel(period: string): string {
  const [y, m] = period.split("-");
  const idx = Number(m) - 1;
  return y && idx >= 0 && idx < 12 ? `${MONTHS[idx]} ${y}` : period;
}

const PROPERTY_INCLUDE = {
  area: { select: { name: true } },
  project: { select: { name: true } },
} as const;

type PropertyWithRefs = Property & {
  area: { name: string } | null;
  project: { name: string } | null;
};

type ProjectWithArea = Project & { area: { name: string; slug: string } | null };

function toCardData(p: PropertyWithRefs): PropertyCardData {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    price: p.price,
    originalPrice: p.originalPrice,
    psf: p.builtUp > 0 ? Math.round((p.price / p.builtUp) * 100) / 100 : null,
    listingType: p.listingType,
    propertyType: p.propertyType,
    tenure: p.tenure,
    bedrooms: p.bedrooms,
    bathrooms: p.bathrooms,
    carParks: p.carParks,
    builtUp: p.builtUp,
    address: p.address,
    images: p.images,
    featured: p.featured,
    verification: p.verification,
    status: p.status,
    areaName: p.area?.name ?? null,
    projectName: p.project?.name ?? null,
  };
}

const QUICK_LINKS = [
  { href: "/areas", label: "Explore areas" },
  { href: "/market-intelligence", label: "Market prices" },
  { href: "/banking", label: "Compare loans" },
] as const;

const FEATURES: { href: string; icon: LucideIcon; title: string; desc: string }[] = [
  {
    href: "/properties",
    icon: Building2,
    title: "Buy property",
    desc: "Verified subsale listings with price history, psf evidence and direct agent contact.",
  },
  {
    href: "/areas",
    icon: MapPin,
    title: "Explore areas",
    desc: "Area guides covering median prices, rental yields, transit and amenities.",
  },
  {
    href: "/market-intelligence",
    icon: BarChart3,
    title: "Market intelligence",
    desc: "National, state and area price trends built on transaction records.",
  },
  {
    href: "/home-loan",
    icon: Calculator,
    title: "Home loan tools",
    desc: "Affordability, repayment and DSR checks before you make an offer.",
  },
  {
    href: "/banking",
    icon: Landmark,
    title: "Banking comparison",
    desc: "Indicative rates, financing margins and lock-in periods across Malaysian banks.",
  },
  {
    href: "/investment",
    icon: TrendingUp,
    title: "Investment calculators",
    desc: "Rental yield, ROI and cash-flow projections for every listing.",
  },
];

const POPULAR_AREA_SLUGS = ["klcc", "mont-kiara", "bangsar", "petaling-jaya", "subang-jaya", "cyberjaya"];

// ---------- page ----------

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
      <section className="relative isolate overflow-hidden bg-charcoal">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          {heroUrl ? (
            <Image
              src={heroUrl}
              alt="Modern Kuala Lumpur residential towers at dusk"
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-r from-charcoal/95 via-charcoal/75 to-charcoal/30" />
        </div>
        {/* Agent cutout — sits just above the hero image layer (z-0 vs -z-10 background),
            below the text content. Decorative, hidden below lg so content keeps full width. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-0 hidden w-[34%] max-w-[520px] select-none lg:block [mask-image:linear-gradient(to_right,transparent,black_14%)]"
        >
          <Image
            src="/uploads/hero-agent-cutout.webp"
            alt=""
            fill
            priority
            sizes="(min-width: 1024px) 34vw, 0vw"
            className="object-contain object-bottom"
          />
        </div>
        <div className="mx-auto flex min-h-[520px] w-full max-w-7xl flex-col justify-center px-4 py-14 lg:px-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-bronze-light sm:text-xs">
            Malaysian subsale property intelligence
          </p>
          <h1 className="mt-3 max-w-2xl text-3xl font-semibold leading-tight text-white sm:text-4xl lg:text-[44px] lg:leading-[1.15]">
            Buy subsale property with evidence, not guesswork.
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
            Verified resale listings, area-level price trends, loan comparison and investment math — everything
            you need in one place.
          </p>

          <div className="mt-7 max-w-3xl">
            <HeroSearchBar areas={searchAreas} />
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {QUICK_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
              >
                {l.label}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ))}
          </div>

          <div className="mt-8 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
            {heroStats.map((s) => (
              <div
                key={s.label}
                className="rounded-lg border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-sm"
              >
                <p className="font-serif text-xl font-semibold text-white">
                  {s.value.toLocaleString("en-MY")}
                </p>
                <p className="mt-0.5 text-xs text-white/70">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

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

      {/* 7. Why RumahIQ */}
      <WhyRumahiqSection />

      {/* 8. News + knowledge hub */}
      <Suspense fallback={<NewsFallback />}>
        <NewsAndBlogSection />
      </Suspense>

      {/* 9. CTA band */}
      <CtaBand image={heroSecondaryUrl} />
    </div>
  );
}

// ---------- section: featured properties ----------

async function FeaturedPropertiesSection() {
  const items = await db.property.findMany({
    where: { status: "ACTIVE", listingType: "SALE", featured: true },
    orderBy: { postedAt: "desc" },
    take: 8,
    include: PROPERTY_INCLUDE,
  });

  return (
    <Section
      title="Featured properties"
      description="Hand-picked subsale listings, newest first."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/properties">
            View all listings
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      }
      contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      {items.length > 0 ? (
        items.map((p) => <PropertyCard key={p.id} property={toCardData(p)} />)
      ) : (
        <EmptyState
          className="sm:col-span-2 lg:col-span-3 xl:col-span-4"
          icon={Building2}
          title="No featured properties yet"
          description="Featured subsale listings will appear here as soon as they are published."
          action={
            <Button asChild size="sm">
              <Link href="/properties">Browse all listings</Link>
            </Button>
          }
        />
      )}
    </Section>
  );
}

function FeaturedFallback() {
  return (
    <Section title="Featured properties" contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <PropertyCardSkeleton key={i} />
      ))}
    </Section>
  );
}

// ---------- section: recently added + price reductions ----------

async function RecentAndReducedSection() {
  const [recent, reducedRaw] = await Promise.all([
    db.property.findMany({
      where: { status: "ACTIVE", listingType: "SALE" },
      orderBy: { postedAt: "desc" },
      take: 4,
      include: PROPERTY_INCLUDE,
    }),
    db.property.findMany({
      where: { status: "ACTIVE", listingType: "SALE", originalPrice: { not: null } },
      orderBy: { postedAt: "desc" },
      take: 20,
      include: PROPERTY_INCLUDE,
    }),
  ]);
  // price < originalPrice cannot be expressed as a column comparison in Prisma — filter in JS
  const reduced = reducedRaw
    .filter((p) => p.originalPrice != null && p.price < p.originalPrice)
    .slice(0, 4);

  const headerLinkClass =
    "inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-sm text-sm font-medium text-bronze-dark hover:underline sm:min-h-0";

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" aria-label="Recently added and price reductions">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        <div>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Recently added</h2>
            <Link href="/properties" className={headerLinkClass}>
              View all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {recent.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {recent.map((p) => (
                <PropertyCard key={p.id} property={toCardData(p)} compact />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Building2}
              title="No active listings yet"
              description="New subsale listings appear here as soon as agents publish them."
              action={
                <Button asChild size="sm">
                  <Link href="/properties">Browse all listings</Link>
                </Button>
              }
            />
          )}
        </div>

        <div>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Price reductions</h2>
            <Link href="/properties?reduced=1" className={headerLinkClass}>
              View price-reduced
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          {reduced.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {reduced.map((p) => (
                <PropertyCard key={p.id} property={toCardData(p)} compact />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Tag}
              title="No price reductions right now"
              description="When sellers adjust their asking price, those listings are highlighted here."
              action={
                <Button asChild size="sm">
                  <Link href="/properties">Browse all listings</Link>
                </Button>
              }
            />
          )}
        </div>
      </div>
    </section>
  );
}

function TwoColumnFallback() {
  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" aria-hidden="true">
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        {[0, 1].map((col) => (
          <div key={col}>
            <Skeleton className="mb-5 h-7 w-44" />
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <PropertyCardSkeleton key={i} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------- section: popular areas ----------

async function PopularAreasSection() {
  const [areas, grouped] = await Promise.all([
    db.area.findMany({
      where: { slug: { in: POPULAR_AREA_SLUGS } },
      orderBy: { volume12m: "desc" },
      take: 6,
    }),
    db.property.groupBy({ by: ["areaId"], where: { status: "ACTIVE" }, _count: { _all: true } }),
  ]);
  const countByArea = new Map(grouped.map((g) => [g.areaId, g._count._all]));

  return (
    <Section
      title="Explore popular areas"
      description="The most-searched neighbourhoods across Klang Valley, with median prices and active listing counts."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/areas">
            All areas
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      }
      contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {areas.length > 0 ? (
        areas.map((a) => <AreaCard key={a.id} area={a} listings={countByArea.get(a.id) ?? 0} />)
      ) : (
        <EmptyState
          className="sm:col-span-2 lg:col-span-3"
          icon={MapPin}
          title="No areas available yet"
          description="Area guides will appear here once they are published."
          action={
            <Button asChild size="sm">
              <Link href="/areas">Go to areas</Link>
            </Button>
          }
        />
      )}
    </Section>
  );
}

function AreaCard({ area, listings }: { area: Area; listings: number }) {
  return (
    <Link
      href={`/areas/${area.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="relative aspect-[16/9] bg-muted">
        {area.image ? (
          <Image
            src={area.image}
            alt={`${area.name}, ${area.state}`}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <MapPin className="h-6 w-6" aria-hidden="true" />
          </div>
        )}
        {area.yoyGrowth != null && (
          <span
            className={cn(
              "absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-white backdrop-blur",
              area.yoyGrowth >= 0 ? "bg-emerald-700/90" : "bg-destructive/90"
            )}
          >
            {area.yoyGrowth >= 0 ? (
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <TrendingDown className="h-3 w-3" aria-hidden="true" />
            )}
            {area.yoyGrowth >= 0 ? "+" : ""}
            {area.yoyGrowth.toFixed(1)}% YoY
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-serif text-base font-semibold transition-colors group-hover:text-bronze-dark">
            {area.name}
          </h3>
          <span className="shrink-0 text-xs text-muted-foreground">{area.state}</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs">
          <span className="text-muted-foreground">
            Median <span className="font-medium text-foreground">{formatPsfShort(area.medianPsf)}</span>
          </span>
          <span className="shrink-0 text-muted-foreground">
            {listings} active {listings === 1 ? "listing" : "listings"}
          </span>
        </div>
      </div>
    </Link>
  );
}

function AreasFallback() {
  return (
    <Section title="Explore popular areas" contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <Skeleton className="aspect-[16/9] w-full rounded-none" />
          <div className="space-y-2.5 p-4">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      ))}
    </Section>
  );
}

// ---------- section: market snapshot ----------

async function MarketSnapshotSection() {
  const stats = await db.marketStatistic.findMany({
    where: { scope: "NATIONAL" },
    orderBy: { period: "desc" },
    take: 12,
  });
  const latest = stats[0];
  const trend: MarketTrendPoint[] = [...stats]
    .reverse()
    .map((s) => ({ period: s.period, value: s.medianPrice }));

  return (
    <Section
      title="Market snapshot"
      description="How the national residential market has moved over the last 12 months."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/market-intelligence">
            Open Market Intelligence
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      }
    >
      {latest ? (
        <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="National median price"
              value={formatRM(latest.medianPrice)}
              sub={`As of ${periodLabel(latest.period)}`}
              icon={Home}
            />
            <StatCard
              label="Monthly transactions"
              value={latest.volume.toLocaleString("en-MY")}
              sub="National volume for the period"
              icon={Activity}
            />
            <StatCard
              label="Median price YoY"
              value={
                latest.yoyChange != null
                  ? `${latest.yoyChange > 0 ? "+" : ""}${latest.yoyChange.toFixed(1)}%`
                  : "—"
              }
              sub="Versus the same month last year"
              icon={Percent}
            />
          </div>
          <div className="mt-6">
            <MarketTrendChart data={trend} />
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Sample market data — connect NAPIC/JPPH via Admin for live data.
          </p>
        </div>
      ) : (
        <EmptyState
          icon={BarChart3}
          title="No market statistics yet"
          description="National market data will appear here once statistics are published."
          action={
            <Button asChild size="sm">
              <Link href="/market-intelligence">Open Market Intelligence</Link>
            </Button>
          }
        />
      )}
    </Section>
  );
}

function MarketFallback() {
  return (
    <Section title="Market snapshot">
      <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
        <Skeleton className="mt-6 h-[260px] w-full rounded-lg" />
      </div>
    </Section>
  );
}

// ---------- section: featured projects ----------

async function FeaturedProjectsSection() {
  const projects = await db.project.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ verified: "desc" }, { name: "asc" }],
    take: 4,
    include: { area: { select: { name: true, slug: true } } },
  });

  return (
    <Section
      title="Featured projects"
      description="Resale-ready developments with verified data and interactive 3D building views."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/projects">
            All projects
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      }
      contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {projects.length > 0 ? (
        projects.map((p) => <ProjectCard key={p.id} project={p} />)
      ) : (
        <EmptyState
          className="sm:col-span-2 lg:col-span-4"
          icon={Building2}
          title="No projects available yet"
          description="Featured developments will appear here once they are published."
          action={
            <Button asChild size="sm">
              <Link href="/projects">Go to projects</Link>
            </Button>
          }
        />
      )}
    </Section>
  );
}

function ProjectCard({ project }: { project: ProjectWithArea }) {
  const img = project.image || parseList<string>(project.images)[0];
  return (
    <Link
      href={`/projects/${project.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="relative aspect-[16/10] bg-muted">
        {img ? (
          <Image
            src={img}
            alt={project.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
        )}
        <Badge className="absolute left-2.5 top-2.5 border-white/70 bg-charcoal/80 text-white backdrop-blur hover:bg-charcoal/80">
          <Box className="mr-1 h-3 w-3" aria-hidden="true" />
          3D view
        </Badge>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-1 text-sm font-medium transition-colors group-hover:text-bronze-dark">
          {project.name}
        </h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="line-clamp-1">{project.area?.name ?? "Klang Valley"}</span>
        </p>
        <p className="mt-2 line-clamp-1 text-xs text-muted-foreground">{project.developer}</p>
        <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs">
          <span className="text-muted-foreground">
            {project.completionYear ? `Completed ${project.completionYear}` : "Completion year —"}
          </span>
          <span className="shrink-0 font-medium text-foreground">{formatPsfShort(project.medianPsf)}</span>
        </div>
      </div>
    </Link>
  );
}

function ProjectsFallback() {
  return (
    <Section title="Featured projects" contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <Skeleton className="aspect-[16/10] w-full rounded-none" />
          <div className="space-y-2.5 p-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </Section>
  );
}

// ---------- section: why RumahIQ ----------

function WhyRumahiqSection() {
  return (
    <div className="border-y bg-white">
      <Section
        title="Why RumahIQ"
        description="Listings, location data, financing and investment math — connected in one platform."
        contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {FEATURES.map((f) => (
          <Link
            key={f.href}
            href={f.href}
            className="group flex flex-col rounded-lg border bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-bronze-50 text-bronze-dark">
              <f.icon className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-sm font-semibold transition-colors group-hover:text-bronze-dark">
              {f.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{f.desc}</p>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-bronze-dark">
              Learn more
              <ArrowRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </span>
          </Link>
        ))}
      </Section>
    </div>
  );
}

// ---------- section: news + knowledge hub ----------

async function NewsAndBlogSection() {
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
              {news.map((n) => (
                <NewsRow key={n.id} article={n} />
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
              {posts.map((b) => (
                <BlogRow key={b.id} post={b} />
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

function NewsFallback() {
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

// ---------- section: CTA band ----------

function CtaBand({ image }: { image?: string }) {
  return (
    <section className="relative isolate overflow-hidden bg-charcoal">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {image ? (
          <Image
            src={image}
            alt=""
            fill
            sizes="100vw"
            className="object-cover"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-charcoal/95 via-charcoal/85 to-charcoal/55" />
      </div>
      <div className="mx-auto flex w-full max-w-7xl flex-col items-start gap-6 px-4 py-12 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="max-w-xl">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">Ready to run the numbers?</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/70">
            Compare indicative home loan packages, model your monthly repayments and see what you can
            comfortably afford before you make an offer.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" className="bg-bronze hover:bg-bronze-dark">
            <Link href="/banking">Compare home loans</Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"
          >
            <Link href="/contact-us">Talk to us</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
