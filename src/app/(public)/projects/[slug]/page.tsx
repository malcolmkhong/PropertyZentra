import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Building2, MapPin, ReceiptText, SearchX } from "lucide-react";
import { db } from "@/lib/db";
import { parseList, formatRM, formatPsfShort, labelize, TENURE_LABELS } from "@/lib/format";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PropertyCard, type PropertyCardData } from "@/components/property/property-card";
import type { MapMarker } from "@/components/map/map-view";
import { ProjectCard } from "../_components/project-card";
import { amenityMarkers, type AmenityItem } from "./_components/amenity-markers";
import { BuildingViewer } from "./_components/building-viewer";
import { AreaTrendChart, type TrendPoint } from "./_components/area-trend-chart";
import { ProjectMapIsland } from "./_components/project-map-island";
import { TransactionTable } from "./_components/transaction-table";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const project = await db.project.findUnique({
    where: { slug },
    select: { name: true, type: true, description: true, area: { select: { name: true } } },
  });
  if (!project) return { title: "Project not found" };
  return {
    title: `${project.name} — median psf, listings, transactions`,
    description: `${labelize(project.type)} in ${project.area?.name ?? "Klang Valley"}. ${project.description.slice(0, 120)}`,
    alternates: { canonical: `/projects/${slug}` },
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function periodLabel(period: string): string {
  const [y, m] = period.split("-");
  const idx = parseInt(m ?? "", 10) - 1;
  return `${MONTHS[idx] ?? m ?? ""} ${(y ?? "").slice(2)}`;
}

const MAP_LEGEND: { kind: NonNullable<MapMarker["kind"]>; label: string; color: string }[] = [
  { kind: "property", label: "Building", color: "#A88B63" },
  { kind: "transit", label: "Transit", color: "#3C454D" },
  { kind: "shopping", label: "Shopping", color: "#6D747B" },
  { kind: "healthcare", label: "Healthcare", color: "#B42318" },
];

export default async function ProjectDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await db.project.findUnique({ where: { slug }, include: { area: true } });
  if (!project) notFound();
  const area = project.area;

  const [listings, projectTx, projectTxCount, areaTx, stats, similar] = await Promise.all([
    db.property.findMany({
      where: { projectId: project.id, status: "ACTIVE" },
      orderBy: { postedAt: "desc" },
      take: 6,
    }),
    db.transaction.findMany({ where: { projectId: project.id }, orderBy: { date: "desc" }, take: 10 }),
    db.transaction.count({ where: { projectId: project.id } }),
    area ? db.transaction.findMany({ where: { areaId: area.id }, orderBy: { date: "desc" }, take: 5 }) : Promise.resolve([]),
    area
      ? db.marketStatistic.findMany({ where: { scope: "AREA", scopeValue: area.slug }, orderBy: { period: "asc" } })
      : Promise.resolve([]),
    project.areaId
      ? db.project.findMany({
          where: { areaId: project.areaId, id: { not: project.id }, status: "ACTIVE" },
          orderBy: { name: "asc" },
          take: 3,
        })
      : Promise.resolve([]),
  ]);

  const statPoints: TrendPoint[] = stats.slice(-12).map((s) => ({ label: periodLabel(s.period), psf: s.medianPsf }));

  const facilities = parseList<string>(project.facilities);

  const position =
    project.latitude != null && project.longitude != null
      ? { lat: project.latitude, lng: project.longitude }
      : area
        ? { lat: area.latitude, lng: area.longitude }
        : null;

  const amenitySubset: MapMarker[] =
    area && position
      ? amenityMarkers(position, [
          { kind: "transit", items: parseList<AmenityItem>(area.transit) },
          { kind: "shopping", items: parseList<AmenityItem>(area.shopping) },
          { kind: "healthcare", items: parseList<AmenityItem>(area.healthcare) },
        ])
      : [];

  const locationMarkers: MapMarker[] = position
    ? [{ lat: position.lat, lng: position.lng, label: project.name, kind: "property" }, ...amenitySubset]
    : [];

  const listingCards: PropertyCardData[] = listings.map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    price: p.price,
    originalPrice: p.originalPrice,
    psf: p.builtUp > 0 ? p.price / p.builtUp : undefined,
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
    areaName: area?.name ?? null,
    projectName: project.name,
  }));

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
          ? `RM ${Math.round(project.maintenanceFee * 1000).toLocaleString("en-MY")} / month for 1,000 sqft`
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
          {facts.map((f) => (
            <div key={f.label} className="rounded-lg border bg-card p-4 shadow-sm">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{f.label}</dt>
              <dd className="mt-1.5 font-medium text-foreground">{f.value}</dd>
              {f.sub && <p className="mt-1 text-xs text-muted-foreground">{f.sub}</p>}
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
      <Section title="Facilities" description="Facilities recorded for this building in the RumahIQ directory.">
        {facilities.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {facilities.map((f) => (
              <Badge key={f} variant="secondary" className="rounded-full px-3 py-1 font-normal">
                {f}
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
        {area && statPoints.length > 0 ? (
          <AreaTrendChart points={statPoints} areaName={area.name} />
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
        description={`${listings.length} active ${listings.length === 1 ? "listing" : "listings"} inside ${project.name}.`}
        action={
          <Button asChild variant="outline">
            <Link href={`/properties?q=${encodeURIComponent(project.name)}`}>View all</Link>
          </Button>
        }
      >
        {listingCards.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listingCards.map((p) => (
              <PropertyCard key={p.id} property={p} />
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
          projectTxCount > 0
            ? `Showing ${Math.min(10, projectTxCount)} of ${projectTxCount.toLocaleString("en-MY")} building-level records, latest first.`
            : area
              ? `No building-level records yet — showing the latest transactions in ${area.name} instead.`
              : undefined
        }
      >
        {projectTx.length > 0 ? (
          <>
            <TransactionTable
              rows={projectTx.map((t) => ({
                id: t.id,
                date: t.date,
                price: t.price,
                psf: t.psf,
                size: t.size,
                propertyType: t.propertyType,
                isSample: t.isSample,
              }))}
            />
            <p className="mt-3 text-xs text-muted-foreground">
              Sample market data for demonstration — connect NAPIC/JPPH sources in Admin for live data.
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
            {areaTx.length > 0 && (
              <div className="mt-6">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  Nearby area transactions{area ? ` — ${area.name}` : ""}
                </h3>
                <TransactionTable
                  rows={areaTx.map((t) => ({
                    id: t.id,
                    date: t.date,
                    price: t.price,
                    psf: t.psf,
                    size: t.size,
                    propertyType: t.propertyType,
                    isSample: t.isSample,
                  }))}
                />
                <p className="mt-3 text-xs text-muted-foreground">
                  Sample market data for demonstration — connect NAPIC/JPPH sources in Admin for live data.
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
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {MAP_LEGEND.map((l) => (
              <span
                key={l.kind}
                className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs text-muted-foreground"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: l.color }} aria-hidden />
                {l.label}
              </span>
            ))}
          </div>
          <ProjectMapIsland markers={locationMarkers} center={[position.lng, position.lat]} zoom={15} height={380} />
          <p className="mt-2 text-xs text-muted-foreground">
            Amenity markers are indicative, plotted at their approximate recorded distance from the building.
          </p>
        </Section>
      )}

      {/* similar buildings */}
      {similar.length > 0 && (
        <Section
          title="Similar buildings"
          description={area ? `Other residential buildings in ${area.name}.` : undefined}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {similar.map((p) => (
              <ProjectCard
                key={p.id}
                project={{
                  id: p.id,
                  slug: p.slug,
                  name: p.name,
                  developer: p.developer,
                  type: p.type,
                  tenure: p.tenure,
                  areaName: area?.name ?? null,
                  image: p.image,
                  completionYear: p.completionYear,
                  medianPsf: p.medianPsf,
                  floors: p.floors,
                  verified: p.verified,
                }}
              />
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
