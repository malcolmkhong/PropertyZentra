import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BadgeCheck, Info, MapPin, ShieldAlert, ShieldCheck, ShoppingBag, Sparkles, TrainFront } from "lucide-react";
import { db } from "@/lib/db";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PropertyCardSkeleton } from "@/components/property/property-card";
import type { MapMarker } from "@/components/map/map-view";
import { formatPsf, formatRM, formatDate, parseList } from "@/lib/format";
import { PropertyGallery } from "./_components/property-gallery";
import { AgentCard, type AgentCardInfo } from "./_components/agent-card";
import { KeyFacts } from "./_components/key-facts";
import { PropertyMap } from "./_components/property-map";
import { ThreeViewer, type ThreeVariant } from "./_components/three-viewer";
import { MortgageEstimate } from "./_components/mortgage-estimate";
import { PriceIntelligence } from "./_components/price-intelligence";
import { SimilarProperties } from "./_components/similar-properties";

const LANDED_TYPES = new Set(["TERRACE", "SEMI_DETACHED", "BUNGALOW", "TOWNHOUSE"]);

type Amenity = { name: string; distanceKm?: number; type?: string };

const AMENITY_KINDS: { key: "transit" | "education" | "shopping" | "healthcare" | "groceries" | "parks"; kind: NonNullable<MapMarker["kind"]>; legend: string }[] = [
  { key: "transit", kind: "transit", legend: "Transit" },
  { key: "education", kind: "education", legend: "Education" },
  { key: "shopping", kind: "shopping", legend: "Shopping" },
  { key: "healthcare", kind: "healthcare", legend: "Healthcare" },
  { key: "groceries", kind: "groceries", legend: "Groceries" },
  { key: "parks", kind: "parks", legend: "Parks" },
];

const LEGEND_COLORS: Record<string, string> = {
  property: "#A88B63",
  transit: "#3C454D",
  education: "#6D747B",
  shopping: "#6D747B",
  healthcare: "#B42318",
  groceries: "#6D747B",
  parks: "#5D7B5A",
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const property = await db.property.findUnique({
    where: { slug },
    include: { area: { select: { name: true, state: true } } },
  });
  if (!property) return { title: "Property not found | RumahIQ" };

  const summary = `${property.bedrooms} bed, ${property.bathrooms} bath, ${Math.round(property.builtUp).toLocaleString("en-MY")} sqft ${
    property.area?.name ? `in ${property.area.name}` : property.address
  }. ${property.listingType === "SALE" ? `Asking RM ${Math.round(property.price).toLocaleString("en-MY")}.` : `RM ${Math.round(property.price).toLocaleString("en-MY")}/month.`}`;

  const images = parseList<string>(property.images);
  return {
    title: `${property.title} | RumahIQ`,
    description: summary.slice(0, 158),
    alternates: { canonical: `/property/${property.slug}` },
    openGraph: {
      title: property.title,
      description: summary.slice(0, 158),
      images: images.length > 0 ? [images[0]] : undefined,
    },
  };
}

export default async function PropertyDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const property = await db.property.findUnique({
    where: { slug },
    include: {
      area: true,
      project: true,
      agent: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          avatar: true,
          bio: true,
          agency: true,
          license: true,
        },
      },
    },
  });
  if (!property) notFound();

  // View counter for the page render (API route counts its own calls too).
  try {
    await db.property.update({ where: { id: property.id }, data: { viewCount: { increment: 1 } } });
  } catch {
    // never fail the page for analytics
  }

  const images = parseList<string>(property.images);
  const isRent = property.listingType === "RENT";
  const reduced = property.originalPrice != null && property.originalPrice > property.price;
  const psf = property.builtUp > 0 ? Math.round(property.price / property.builtUp) : null;

  const status = property.status;
  const closedBanner =
    status === "SOLD"
      ? "This property has been sold — the listing is kept for market reference."
      : status === "RENTED"
        ? "This property has been rented out — the listing is kept for reference."
        : null;

  const agentInfo: AgentCardInfo = {
    propertyId: property.id,
    propertyTitle: property.title,
    listingType: property.listingType,
    name: property.agent?.name ?? property.agentName ?? "RumahIQ Listings",
    agency: property.agent?.agency ?? property.agency,
    license: property.agent?.license ?? null,
    phone: property.agent?.phone ?? property.agentPhone,
    email: property.agent?.email ?? property.agentEmail,
    avatar: property.agent?.avatar ?? null,
  };

  const facilities = parseList<string>(property.project?.facilities ?? property.facilities);

  const threeVariant: ThreeVariant =
    property.project?.floors && property.project.floors > 5
      ? "building"
      : LANDED_TYPES.has(property.propertyType)
        ? "house"
        : "none";

  // ---- Location & neighbourhood data ------------------------------------
  const lat = property.latitude ?? property.area?.latitude ?? null;
  const lng = property.longitude ?? property.area?.longitude ?? null;
  const amenities = property.area
    ? {
        transit: parseList<Amenity>(property.area.transit),
        education: parseList<Amenity>(property.area.education),
        shopping: parseList<Amenity>(property.area.shopping),
        healthcare: parseList<Amenity>(property.area.healthcare),
        groceries: parseList<Amenity>(property.area.groceries),
        parks: parseList<Amenity>(property.area.parks),
      }
    : null;

  const markers: MapMarker[] = [];
  if (lat != null && lng != null) {
    markers.push({
      lat,
      lng,
      kind: "property",
      label: property.title,
      price: `${formatRM(property.price)}${isRent ? "/mo" : ""}`,
    });
    // Amenity JSON has no coordinates — synthesise deterministic, distance-scaled
    // offsets around the property (illustrative positions, clearly captioned).
    AMENITY_KINDS.forEach((cfg, kindIdx) => {
      (amenities?.[cfg.key] ?? []).forEach((item, i) => {
        const radius = Math.min(0.028, Math.max(0.0018, (item.distanceKm ?? 0.8) * 0.008));
        const angle = i * 2.399 + kindIdx * 0.7;
        markers.push({
          lat: lat + Math.sin(angle) * radius,
          lng: lng + Math.cos(angle) * radius,
          kind: cfg.kind,
          label: item.name,
        });
      });
    });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-8 lg:py-8">
      <Breadcrumbs
        className="mb-5"
        items={[
          { label: "Buy Property", href: "/properties" },
          ...(property.area
            ? [{ label: property.area.name, href: `/areas/${property.area.slug}` }]
            : []),
          { label: property.title },
        ]}
      />

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Main column */}
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <PropertyGallery images={images} title={property.title} />

          {/* Title, badges, price */}
          <div>
            {closedBanner && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-bronze-100 bg-bronze-50 px-4 py-3 text-sm font-medium text-bronze-dark">
                <Info className="h-4 w-4 shrink-0" aria-hidden />
                {closedBanner}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className={isRent ? "bg-charcoal text-white" : "bg-bronze text-white hover:bg-bronze"}>
                {isRent ? "For Rent" : "For Sale"}
              </Badge>
              {property.featured && (
                <Badge variant="outline" className="gap-1 border-bronze-100 bg-bronze-50 text-bronze-dark">
                  <Sparkles className="h-3 w-3" aria-hidden />
                  Featured
                </Badge>
              )}
              {property.verification === "VERIFIED" && (
                <Badge variant="outline" className="gap-1 border-bronze-100 bg-bronze-50 text-bronze-dark">
                  <BadgeCheck className="h-3 w-3" aria-hidden />
                  Verified listing
                </Badge>
              )}
              {property.verification === "AGENT_SUBMITTED" && (
                <Badge variant="outline" className="gap-1 text-muted-foreground">
                  <ShieldCheck className="h-3 w-3" aria-hidden />
                  Agent-submitted
                </Badge>
              )}
              {property.verification === "UNVERIFIED" && (
                <Badge variant="outline" className="gap-1 text-muted-foreground">
                  <ShieldAlert className="h-3 w-3" aria-hidden />
                  Unverified listing
                </Badge>
              )}
            </div>

            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {property.title}
            </h1>
            <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden />
              {property.address}
              {property.postcode ? `, ${property.postcode}` : ""}
              {property.city ? `, ${property.city}` : ""}
              {property.state ? `, ${property.state}` : ""}
            </p>

            <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-1.5">
              <span className="font-serif text-3xl font-semibold tracking-tight text-foreground">
                {formatRM(property.price)}
                {isRent && <span className="text-base font-normal text-muted-foreground"> /month</span>}
              </span>
              {reduced && <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">Reduced</Badge>}
              {reduced && property.originalPrice != null && (
                <span className="text-sm text-muted-foreground line-through">
                  {formatRM(property.originalPrice)}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {psf != null ? `${formatPsf(psf)} · ` : ""}Last updated {formatDate(property.updatedAt)}
            </p>
          </div>

          <section aria-labelledby="key-facts">
            <h2 id="key-facts" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
              Key facts
            </h2>
            <KeyFacts
              bedrooms={property.bedrooms}
              bathrooms={property.bathrooms}
              carParks={property.carParks}
              builtUp={property.builtUp}
              landArea={property.landArea}
              floor={property.floor}
              totalFloors={property.totalFloors}
              tenure={property.tenure}
              furnish={property.furnish}
              condition={property.condition}
              occupancy={property.occupancy}
              facing={property.facing}
              maintenanceFee={property.maintenanceFee}
              propertyType={property.propertyType}
              referenceId={property.id}
            />
          </section>

          <section aria-labelledby="about" className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <h2 id="about" className="text-lg font-semibold tracking-tight sm:text-xl">
              About this property
            </h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-foreground/90">
              {property.description}
            </p>
          </section>

          {facilities.length > 0 && (
            <section aria-labelledby="facilities" className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
              <h2 id="facilities" className="text-lg font-semibold tracking-tight sm:text-xl">
                Facilities
              </h2>
              <ul className="mt-3.5 flex flex-wrap gap-2">
                {facilities.map((f) => (
                  <li
                    key={f}
                    className="rounded-full border bg-background px-3 py-1.5 text-xs font-normal text-foreground/90"
                  >
                    {f}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {threeVariant !== "none" && (
            <section aria-labelledby="visualization">
              <h2 id="visualization" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
                3D visualization
              </h2>
              <ThreeViewer
                variant={threeVariant}
                floors={property.project?.floors}
                projectName={property.project?.name}
                bedrooms={property.bedrooms}
                title={property.title}
              />
            </section>
          )}

          <section aria-labelledby="location">
            <h2 id="location" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
              Location &amp; neighbourhood
            </h2>
            <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
              <PropertyMap markers={markers} />
              <div className="border-t px-4 py-3">
                <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {["property", ...AMENITY_KINDS.map((k) => k.kind)].map((k) => (
                    <li key={k} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span
                        aria-hidden
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: LEGEND_COLORS[k] }}
                      />
                      {k === "property" ? "Property" : AMENITY_KINDS.find((a) => a.kind === k)?.legend ?? k}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground/80">
                  Amenity positions are approximate, scaled by their distance from the listing.
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <NearbyCard
                icon={TrainFront}
                title="Transit nearby"
                items={amenities?.transit ?? []}
                renderMeta={(a) => a.type}
              />
              <NearbyCard
                icon={ShoppingBag}
                title="Shopping nearby"
                items={amenities?.shopping ?? []}
              />
            </div>
          </section>

          <section aria-labelledby="price-intel">
            <h2 id="price-intel" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
              Price intelligence
            </h2>
            <Suspense fallback={<PriceIntelSkeleton />}>
              <PriceIntelligence
                areaId={property.areaId}
                areaSlug={property.area?.slug}
                areaName={property.area?.name}
                psf={psf}
                priceHistoryJson={property.priceHistory}
              />
            </Suspense>
          </section>

          {property.listingType === "SALE" && (
            <section aria-labelledby="mortgage">
              <h2 id="mortgage" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
                Mortgage estimate
              </h2>
              <MortgageEstimate price={property.price} />
            </section>
          )}
        </div>

        {/* Sidebar */}
        <div>
          <div className="lg:sticky lg:top-24">
            <AgentCard info={agentInfo} />
          </div>
        </div>
      </div>

      <Suspense fallback={<SimilarSkeleton />}>
        <SimilarSection areaId={property.areaId} propertyType={property.propertyType} excludeId={property.id} />
      </Suspense>
    </div>
  );
}

function NearbyCard({
  icon: Icon,
  title,
  items,
  renderMeta,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  items: Amenity[];
  renderMeta?: (a: Amenity) => string | undefined;
}) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="h-4 w-4 text-bronze-dark" aria-hidden />
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No records available.</p>
      ) : (
        <ul className="mt-3 divide-y">
          {items.map((a) => {
            const meta = [renderMeta?.(a), a.distanceKm != null ? `${a.distanceKm} km` : null]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={a.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate text-foreground/90">{a.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PriceIntelSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-5">
          <Skeleton className="h-5 w-48" />
          <div className="mt-4 space-y-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
        <div className="rounded-lg border bg-card p-5">
          <Skeleton className="h-5 w-56" />
          <div className="mt-4 space-y-3">
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-2.5 w-4/5" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      </div>
      <div className="rounded-lg border bg-card">
        <div className="border-b px-5 py-3.5">
          <Skeleton className="h-5 w-64" />
        </div>
        <div className="space-y-2.5 p-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

function SimilarSkeleton() {
  return (
    <div className="mt-10" aria-hidden>
      <Skeleton className="mb-1.5 h-4 w-32" />
      <Skeleton className="mb-6 h-6 w-48" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <PropertyCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

/** Full-width similar listings band below the main grid. */
async function SimilarSection({
  areaId,
  propertyType,
  excludeId,
}: {
  areaId: string | null;
  propertyType: string;
  excludeId: string;
}) {
  return (
    <section aria-labelledby="similar" className="mt-10">
      <h2 id="similar" className="text-xl font-semibold tracking-tight sm:text-2xl">
        Similar properties
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Other active listings in the same area and property type.
      </p>
      <div className="mt-6">
        <SimilarProperties areaId={areaId} propertyType={propertyType} excludeId={excludeId} />
      </div>
    </section>
  );
}
