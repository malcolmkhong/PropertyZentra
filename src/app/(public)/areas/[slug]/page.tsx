import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Activity,
  BadgeCheck,
  Banknote,
  Building2,
  MapPin,
  Percent,
  ReceiptText,
  Ruler,
  SearchX,
  TrendingUp,
} from "lucide-react";
import { db } from "@/lib/db";
import { parseList, formatRM, formatPsfShort } from "@/lib/format";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { Section } from "@/components/layout/section";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PropertyCard, type PropertyCardData } from "@/components/property/property-card";
import type { MapMarker } from "@/components/map/map-view";
import { amenityMarkers } from "./_components/amenity-markers";
import { AreaMapIsland } from "./_components/area-map-island";
import { PriceTrendChart, type TrendPoint } from "./_components/price-trend-chart";
import { SaveAreaButton } from "./_components/save-area-button";
import { TransactionTable } from "./_components/transaction-table";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const area = await db.area.findUnique({ where: { slug }, select: { name: true, description: true } });
  if (!area) return { title: "Area not found" };
  return {
    title: `${area.name} area guide — median prices, transactions, listings`,
    description: area.description.slice(0, 155),
    alternates: { canonical: `/areas/${slug}` },
  };
}

type Amenity = { name: string; distanceKm: number; type?: string };

const AMENITY_SECTIONS: { key: keyof Pick<
  import("@prisma/client").Area,
  "transit" | "education" | "shopping" | "healthcare" | "groceries" | "parks"
>; kind: NonNullable<MapMarker["kind"]>; label: string }[] = [
  { key: "transit", kind: "transit", label: "Transit" },
  { key: "education", kind: "education", label: "Education" },
  { key: "shopping", kind: "shopping", label: "Shopping" },
  { key: "healthcare", kind: "healthcare", label: "Healthcare" },
  { key: "groceries", kind: "groceries", label: "Groceries" },
  { key: "parks", kind: "parks", label: "Parks" },
];

const LEGEND_COLORS: Record<string, string> = {
  area: "#252B30",
  transit: "#3C454D",
  education: "#6D747B",
  shopping: "#6D747B",
  healthcare: "#B42318",
  groceries: "#6D747B",
  parks: "#5D7B5A",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function periodLabel(period: string): string {
  const [y, m] = period.split("-");
  const idx = parseInt(m ?? "", 10) - 1;
  return `${MONTHS[idx] ?? m ?? ""} ${(y ?? "").slice(2)}`;
}

export default async function AreaDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const area = await db.area.findUnique({ where: { slug } });
  if (!area) notFound();

  const [listings, listingCount, transactions, txCount, projects, stats] = await Promise.all([
    db.property.findMany({
      where: { areaId: area.id, status: "ACTIVE" },
      orderBy: { postedAt: "desc" },
      take: 6,
    }),
    db.property.count({ where: { areaId: area.id, status: "ACTIVE" } }),
    db.transaction.findMany({ where: { areaId: area.id }, orderBy: { date: "desc" }, take: 10 }),
    db.transaction.count({ where: { areaId: area.id } }),
    db.project.findMany({ where: { areaId: area.id, status: "ACTIVE" }, orderBy: { name: "asc" } }),
    db.marketStatistic.findMany({ where: { scope: "AREA", scopeValue: slug }, orderBy: { period: "asc" } }),
  ]);

  const statPoints: TrendPoint[] = stats.slice(-12).map((s) => ({ label: periodLabel(s.period), psf: s.medianPsf }));

  // rental yield derived from avg monthly rent psf x 12 / median psf
  const yieldPct =
    area.avgRentPsf != null && area.medianPsf
      ? (area.avgRentPsf * 12 * 100) / area.medianPsf
      : area.rentalYield;

  const amenityCategories = AMENITY_SECTIONS.map((s) => ({
    kind: s.kind,
    label: s.label,
    items: parseList<Amenity>(area[s.key]),
  }));

  const areaMarker: MapMarker = {
    lat: area.latitude,
    lng: area.longitude,
    label: area.name,
    kind: "area",
  };
  const markers: MapMarker[] = [
    areaMarker,
    ...amenityMarkers(
      { lat: area.latitude, lng: area.longitude },
      amenityCategories.map((c) => ({ kind: c.kind, items: c.items }))
    ),
  ];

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
    areaName: area.name,
  }));

  return (
    <>
      <div className="mx-auto w-full max-w-7xl px-4 pt-5 lg:px-8">
        <Breadcrumbs items={[{ label: "Explore Areas", href: "/areas" }, { label: area.name }]} />
      </div>

      {/* hero */}
      <div className="relative mt-4 h-56 w-full overflow-hidden">
        {area.image ? (
          <Image src={area.image} alt={`${area.name}, ${area.city}`} fill priority sizes="100vw" className="object-cover" />
        ) : (
          <div className="h-full w-full bg-muted" />
        )}
        <div className="absolute inset-0 bg-charcoal/55" aria-hidden />
        <div className="absolute inset-0 flex items-end">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-end justify-between gap-3 px-4 pb-5 lg:px-8">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-white/80">
                <MapPin className="h-3.5 w-3.5" aria-hidden />
                {area.city}, {area.state}
              </p>
              <h1 className="mt-1.5 font-serif text-3xl font-semibold tracking-tight text-white sm:text-4xl">{area.name}</h1>
            </div>
            <SaveAreaButton areaId={area.id} />
          </div>
        </div>
      </div>

      {/* description */}
      <div className="mx-auto w-full max-w-7xl px-4 pt-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{area.state}</Badge>
          <Badge variant="secondary">{area.city}</Badge>
          {area.district && <Badge variant="outline">{area.district}</Badge>}
          {area.postcode && <span className="text-xs text-muted-foreground">{area.postcode}</span>}
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">{area.description}</p>
      </div>

      {/* stats row */}
      <div className="mx-auto w-full max-w-7xl px-4 pb-2 pt-6 lg:px-8">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <StatCard
            label="Median psf"
            value={area.medianPsf != null ? formatRM(area.medianPsf) : "—"}
            sub="per square foot"
            icon={Ruler}
          />
          <StatCard
            label="Median price"
            value={formatRM(area.medianPrice, { compact: true })}
            sub="transacted median"
            icon={Banknote}
          />
          <StatCard
            label="Rental yield"
            value={yieldPct != null ? `${yieldPct.toFixed(1)}%` : "—"}
            sub="avg monthly rent psf x 12"
            icon={Percent}
          />
          <StatCard label="12-month volume" value={area.volume12m != null ? area.volume12m.toLocaleString("en-MY") : "—"} sub="transactions, past 12 months" icon={Activity} />
          <StatCard
            label="YoY growth"
            value={area.yoyGrowth != null ? `${area.yoyGrowth >= 0 ? "+" : ""}${area.yoyGrowth.toFixed(1)}%` : "—"}
            trend={area.yoyGrowth}
            sub="median psf vs 12 months ago"
            icon={TrendingUp}
          />
        </div>
      </div>

      {/* map */}
      <Section
        title="Location & amenities"
        description="The shaded circle marks a 1.5 km radius around the area centre. Click any marker for details."
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {[{ kind: "area", label: "Area" }, ...AMENITY_SECTIONS].map((l) => (
            <span
              key={l.kind}
              className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs text-muted-foreground"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: LEGEND_COLORS[l.kind] }} aria-hidden />
              {l.label}
            </span>
          ))}
        </div>
        <AreaMapIsland markers={markers} center={[area.longitude, area.latitude]} zoom={14} radiusKm={1.5} height={420} />
        <p className="mt-2 text-xs text-muted-foreground">
          Amenity markers are plotted at their approximate recorded distance from the area centre — positions are indicative.
        </p>
      </Section>

      {/* amenities accordion */}
      <Section title="Amenities nearby" description="Recorded amenities around the area centre with approximate distances.">
        <Accordion
          type="single"
          collapsible
          defaultValue="item-0"
          className="rounded-lg border bg-card px-4 shadow-sm"
        >
          {amenityCategories.map((cat, i) => (
            <AccordionItem key={cat.kind} value={`item-${i}`}>
              <AccordionTrigger className="text-sm font-medium hover:no-underline">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: LEGEND_COLORS[cat.kind] }} aria-hidden />
                  {cat.label}
                  <span className="text-xs font-normal text-muted-foreground">({cat.items.length})</span>
                </span>
              </AccordionTrigger>
              <AccordionContent>
                {cat.items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">—</p>
                ) : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {cat.items.map((item, idx) => (
                      <li
                        key={`${item.name}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-md border border-border/70 px-3 py-2"
                      >
                        <span className="min-w-0 text-sm">
                          {"type" in item && item.type ? (
                            <Badge variant="secondary" className="mr-2 align-middle text-[10px]">
                              {item.type}
                            </Badge>
                          ) : null}
                          {item.name}
                        </span>
                        <Badge variant="outline" className="shrink-0 font-normal text-muted-foreground">
                          {item.distanceKm} km
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Section>

      {/* price trend */}
      <Section title="Price trend" description={`Median psf by month for ${area.name}, last 12 periods.`}>
        {statPoints.length > 0 ? (
          <PriceTrendChart points={statPoints} />
        ) : (
          <EmptyState
            icon={ReceiptText}
            title="No market data yet"
            description="Monthly median psf statistics for this area are not available yet."
          />
        )}
      </Section>

      {/* transactions */}
      <Section
        title="Transaction records"
        description={
          txCount > 0
            ? `Showing ${Math.min(10, txCount)} of ${txCount.toLocaleString("en-MY")} recorded transactions in ${area.name}, latest first.`
            : undefined
        }
      >
        {transactions.length > 0 ? (
          <>
            <TransactionTable
              rows={transactions.map((t) => ({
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
          <EmptyState
            icon={ReceiptText}
            title="No transaction records"
            description="There are no recorded transactions for this area yet."
          />
        )}
      </Section>

      {/* listings */}
      <Section
        title="Available subsale listings"
        description={`${listingCount.toLocaleString("en-MY")} active ${listingCount === 1 ? "listing" : "listings"} in ${area.name}.`}
        action={
          <Button asChild variant="outline">
            <Link href={`/properties?area=${area.slug}`}>View all in {area.name}</Link>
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
            title="No active listings right now"
            description={`There are no active subsale listings in ${area.name} at the moment. Save the area or check back soon.`}
            action={
              <Button asChild variant="outline">
                <Link href="/properties">Browse all properties</Link>
              </Button>
            }
          />
        )}
      </Section>

      {/* popular projects */}
      {projects.length > 0 && (
        <Section title="Popular projects here" description={`Residential buildings in ${area.name}.`}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {projects.map((p) => (
              <Link
                key={p.id}
                href={`/projects/${p.slug}`}
                className="group overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="relative aspect-[16/9] overflow-hidden bg-muted">
                  {p.image ? (
                    <Image
                      src={p.image}
                      alt={p.name}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">No image</div>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-1 font-serif text-sm font-semibold leading-snug group-hover:text-bronze-dark">
                      {p.name}
                    </h3>
                    {p.verified && <BadgeCheck className="h-4 w-4 shrink-0 text-bronze" aria-label="Verified project" />}
                  </div>
                  <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{p.developer}</p>
                  <div className="mt-3 flex items-center justify-between border-t pt-3 text-xs">
                    <span className="font-medium text-foreground">{formatPsfShort(p.medianPsf)}</span>
                    <span className="text-muted-foreground">{p.completionYear ?? "—"}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <div className="mt-4 flex justify-center">
            <Button asChild variant="outline" size="sm" className="gap-2">
              <Link href="/projects">
                <Building2 className="h-4 w-4" aria-hidden />
                Browse the full project directory
              </Link>
            </Button>
          </div>
        </Section>
      )}

      <div className="mx-auto w-full max-w-7xl px-4 pb-10 lg:px-8">
        <p className="border-t pt-4 text-xs leading-relaxed text-muted-foreground">
          Area profiles are editorial research; verify all data independently before making any purchase decision.
        </p>
      </div>
    </>
  );
}
