/**
 * [INPUT]: depends on request-deduped cached project lookup and cached companion sections for listings, transactions, market statistics and similar projects
 * [OUTPUT]: project detail page and metadata
 * [POS]: public project detail; shares one cached project read between metadata and page
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { BadgeCheck, Building2, MapPin, ReceiptText, SearchX } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { parseList, formatRM, formatPsfShort, formatPeriod, labelize, TENURE_LABELS } from "@/lib/core/format";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PropertyCard } from "@/components/property/property-card";
import type { MapMarker } from "@/components/map/map-view";
import { amenityMarkers, type AmenityItem } from "@/components/map/amenity-markers";
import { MapCard } from "@/components/map/map-card";
import { MapLegend } from "@/components/map/map-legend";
import type { MarkerKind } from "@/components/map/marker-kinds";
import { MedianPsfTrendChart, type MedianPsfPoint } from "@/components/public/median-psf-trend-chart";
import { TransactionTable } from "@/components/public/transaction-table";
import { toPropertyCardData } from "@/components/public/property-card-data";
import { ProjectCard } from "../_components/project-card";
import { BuildingViewer } from "./_components/building-viewer";

const getProjectDetail = cache(
  cachedPublicQuery(
    (slug: string) => db.project.findFirst({ where: { slug, status: "ACTIVE" }, include: { area: true } }),
    ["public-project-detail"],
    { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.projects] },
  ),
);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const project = await getProjectDetail(slug);
  if (!project) return { title: "Project not found" };
  return {
    title: `${project.name} — median psf, listings, transactions`,
    description: `${labelize(project.type)} in ${project.area?.name ?? "Klang Valley"}. ${project.description.slice(0, 120)}`,
    alternates: { canonical: `/projects/${slug}` },
  };
}

const MAP_LEGEND: { kind: MarkerKind; label: string }[] = [
  { kind: "property", label: "Building" },
  { kind: "transit", label: "Transit" },
  { kind: "shopping", label: "Shopping" },
  { kind: "healthcare", label: "Healthcare" },
];

const getProjectSections = cachedPublicQuery(
  (projectId: string, areaId: string | null, areaSlug: string | null) =>
    Promise.all([
      db.property.findMany({
        where: { projectId, status: "ACTIVE" },
        orderBy: { postedAt: "desc" },
        take: 6,
      }),
      db.property.count({ where: { projectId, status: "ACTIVE" } }),
      db.transaction.findMany({ where: { projectId }, orderBy: { date: "desc" }, take: 10 }),
      db.transaction.count({ where: { projectId } }),
      areaId ? db.transaction.findMany({ where: { areaId }, orderBy: { date: "desc" }, take: 5 }) : Promise.resolve([]),
      areaSlug
        ? db.marketStatistic.findMany({ where: { scope: "AREA", scopeValue: areaSlug }, orderBy: { period: "asc" } })
        : Promise.resolve([]),
      areaId
        ? db.project.findMany({
            where: { areaId, id: { not: projectId }, status: "ACTIVE" },
            orderBy: { name: "asc" },
            take: 3,
          })
        : Promise.resolve([]),
    ]),
  ["public-project-detail-sections"],
  {
    revalidate: 60,
    tags: [PUBLIC_CACHE_TAGS.projects, PUBLIC_CACHE_TAGS.properties, PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas],
  },
);

export default async function ProjectDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await getProjectDetail(slug);
  if (!project) notFound();
  const area = project.area;

  const [listings, activeListingCount, projectTransactions, projectTransactionCount, areaTransactions, stats, similarProjects] =
    await getProjectSections(project.id, project.areaId, area?.slug ?? null);

  const trendPoints: MedianPsfPoint[] = stats
    .slice(-12)
    .map((stat) => ({ label: formatPeriod(stat.period, { short: true }), psf: stat.medianPsf }));

  const facilities = parseList<string>(project.facilities);

  const position =
    project.latitude != null && project.longitude != null
      ? { lat: project.latitude, lng: project.longitude }
      : area
        ? { lat: area.latitude, lng: area.longitude }
        : null;

  const nearbyAmenityMarkers: MapMarker[] =
    area && position
      ? amenityMarkers(position, [
          { kind: "transit", items: parseList<AmenityItem>(area.transit) },
          { kind: "shopping", items: parseList<AmenityItem>(area.shopping) },
          { kind: "healthcare", items: parseList<AmenityItem>(area.healthcare) },
        ])
      : [];

  const locationMarkers: MapMarker[] = position
    ? [{ lat: position.lat, lng: position.lng, label: project.name, kind: "property" }, ...nearbyAmenityMarkers]
    : [];

  const listingCards = listings.map((listing) =>
    toPropertyCardData(listing, { areaName: area?.name ?? null, projectName: project.name })
  );

  const facts: { label: string; value: string; sub?: string }[] = [
    { label: "Developer", value: project.developer },
    { label: "Completion year", value: project.completionYear != null ? String(project.completionYear) : "—" },
    { label: "Tenure", value: TENURE_LABELS[project.tenure] ?? labelize(project.tenure) },
    { label: "Total units", value: project.totalUnits != null ? project.totalUnits.toLocaleString("en-MY") : "—" },
    { label: "Blocks", value: project.blocks != null ? String(project.blocks) : "—" },
    { label: "Floors", value: project.floors != null ? String(project.floors) : "—" },
    {
      label: "Maintenance fee",
      value: project.maintenanceFee != null ? `RM ${project.maintenanceFee.toFixed(2)} psf/month` : "—",
      sub:
        project.maintenanceFee != null
          ? `${formatRM(project.maintenanceFee * 1000)} / month for 1,000 sqft`
          : undefined,
    },
    { label: "Median psf", value: formatPsfShort(project.medianPsf) },
    { label: "Price from", value: project.priceFrom != null ? formatRM(project.priceFrom) : "—" },
  ];

  const floors = project.floors && project.floors > 0 ? project.floors : 24;
  const unitsPerFloor = Math.max(2, Math.round((project.totalUnits ?? 0) / Math.max(1, project.blocks ?? 1)));

  return (
    <>
      <div className="mx-auto w-full max-w-7xl px-4 pt-5 lg:px-8">
        <Breadcrumbs items={[{ label: "Projects", href: "/projects" }, { label: project.name }]} />
      </div>

      {/* hero band */}
      <div className="relative mt-4 h-56 w-full overflow-hidden sm:h-64">
        {project.image ? (
          <Image src={project.image} alt={project.name} fill priority sizes="100vw" className="object-cover" />
        ) : (
          <div className="h-full w-full bg-muted" />
        )}
        <div className="absolute inset-0 bg-charcoal/55" aria-hidden />
        <div className="absolute inset-0 flex items-end">
          <div className="mx-auto w-full max-w-7xl px-4 pb-5 lg:px-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-bronze text-white hover:bg-bronze">{labelize(project.type)}</Badge>
              <Badge variant="outline" className="border-white/40 bg-white/10 text-white backdrop-blur">
                {TENURE_LABELS[project.tenure] ?? labelize(project.tenure)}
              </Badge>
              {project.verified && (
                <Badge variant="outline" className="border-white/40 bg-white/10 text-white backdrop-blur">
                  <BadgeCheck className="h-3 w-3" aria-hidden />
                  Verified
                </Badge>
              )}
            </div>
            <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-white sm:text-4xl">{project.name}</h1>
            <p className="mt-1.5 flex items-center gap-1.5 text-sm text-white/80">
              <Building2 className="h-4 w-4" aria-hidden />
              {project.developer}
              {area && (
                <>
                  <span aria-hidden>·</span>
                  <MapPin className="h-3.5 w-3.5" aria-hidden />
                  {area.name}, {area.state}
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* facts grid + description */}
      <div className="mx-auto w-full max-w-7xl px-4 py-8 lg:px-8">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {facts.map((fact) => (
            <div key={fact.label} className="rounded-lg border bg-card p-4 shadow-sm">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{fact.label}</dt>
              <dd className="mt-1.5 font-medium text-foreground">{fact.value}</dd>
              {fact.sub && <p className="mt-1 text-xs text-muted-foreground">{fact.sub}</p>}
            </div>
          ))}
          <div className="rounded-lg border bg-card p-4 shadow-sm">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Verified</dt>
            <dd className="mt-1.5 flex items-center gap-1.5 font-medium text-foreground">
              {project.verified ? (
                <>
                  <BadgeCheck className="h-4 w-4 text-bronze" aria-hidden />
                  Verified
                </>
              ) : (
                "Unverified"
              )}
            </dd>
          </div>
        </dl>

        <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">{project.description}</p>
      </div>

      {/* interactive 3D */}
      <Section
        title="Interactive 3D model"
        description={`Drag to rotate, scroll to zoom and click a floor to inspect it — ${floors} floors rendered from directory data.`}
      >
        <BuildingViewer floors={floors} name={project.name} unitsPerFloor={unitsPerFloor} height={420} />
        <p className="mt-2 text-xs text-muted-foreground">
          Illustrative 3D model — not an exact architectural representation.
        </p>
      </Section>

      {/* facilities */}
      <Section title="Facilities" description="Facilities recorded for this building in the PropertyZentra directory.">
        {facilities.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {facilities.map((facility) => (
              <Badge key={facility} variant="secondary" className="rounded-full px-3 py-1 font-normal">
                {facility}
              </Badge>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">—</p>
        )}
      </Section>

      {/* market trend */}
      <Section
        title="Market trend"
        description={area ? `Area-level median psf trend for ${area.name}, last 12 periods.` : undefined}
      >
        {area && trendPoints.length > 0 ? (
          <MedianPsfTrendChart points={trendPoints} title={`Median psf — ${area.name}`} />
        ) : (
          <EmptyState
            icon={ReceiptText}
            title="No market data yet"
            description="Area-level price statistics for this building's location are not available yet."
          />
        )}
      </Section>

      {/* listings */}
      <Section
        title="Listings in this building"
        description={`${activeListingCount} active ${activeListingCount === 1 ? "listing" : "listings"} inside ${project.name}.`}
        action={
          <Button asChild variant="outline">
            <Link href={`/properties?project=${encodeURIComponent(project.slug)}`}>View all</Link>
          </Button>
        }
      >
        {listingCards.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listingCards.map((card) => (
              <PropertyCard key={card.id} property={card} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={SearchX}
            title="No active listings in this building yet"
            description="Save the project or set a price alert — we will notify you the moment a unit comes to market."
            action={
              <Button asChild variant="outline">
                <Link href="/properties">Browse all subsale listings</Link>
              </Button>
            }
          />
        )}
      </Section>

      {/* recent transactions */}
      <Section
        title="Recent transactions"
        description={
          projectTransactionCount > 0
            ? `Showing ${Math.min(10, projectTransactionCount)} of ${projectTransactionCount.toLocaleString("en-MY")} building-level records, latest first.`
            : area
              ? `No building-level records yet — showing the latest transactions in ${area.name} instead.`
              : undefined
        }
      >
        {projectTransactions.length > 0 ? (
          <>
            <TransactionTable rows={projectTransactions} />
            <p className="mt-3 text-xs text-muted-foreground">
              Sample market data for demonstration — official NAPIC/JPPH figures will replace them when the live source is connected.
            </p>
          </>
        ) : (
          <>
            <EmptyState
              icon={ReceiptText}
              title="No building-level records yet"
              description="NAPIC records are not tagged to this building yet. The latest transactions nearby are shown below."
              className="py-8"
            />
            {areaTransactions.length > 0 && (
              <div className="mt-6">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Nearby area transactions{area ? ` — ${area.name}` : ""}
                </h3>
                <TransactionTable rows={areaTransactions} />
                <p className="mt-3 text-xs text-muted-foreground">
                  Sample market data for demonstration — official NAPIC/JPPH figures will replace them when the live source is connected.
                </p>
              </div>
            )}
          </>
        )}
      </Section>

      {/* location */}
      {position && (
        <Section
          title="Location"
          description={area ? `${area.name}, ${area.city}, ${area.state}.` : undefined}
        >
          <MapLegend items={MAP_LEGEND} />
          <MapCard markers={locationMarkers} center={[position.lng, position.lat]} zoom={15} height={380} />
          <p className="mt-2 text-xs text-muted-foreground">
            Amenity markers are indicative, plotted at their approximate recorded distance from the building.
          </p>
        </Section>
      )}

      {/* similar buildings */}
      {similarProjects.length > 0 && (
        <Section
          title="Similar buildings"
          description={area ? `Other residential buildings in ${area.name}.` : undefined}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {similarProjects.map((similarProject) => (
              <ProjectCard key={similarProject.id} project={{ ...similarProject, areaName: area?.name ?? null }} />
            ))}
          </div>
        </Section>
      )}

      <div className="mx-auto w-full max-w-7xl px-4 pb-10 lg:px-8">
        <p className="border-t pt-4 text-xs leading-relaxed text-muted-foreground">
          Building profiles are editorial research; verify all data independently before making any purchase decision.
        </p>
      </div>
    </>
  );
}
