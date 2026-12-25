/**
 * [INPUT]: depends on cached property detail lookup from public-cache, view counter after(), and detail sections whose companion queries use public-cache
 * [OUTPUT]: renders one listing detail page with shared metadata/page lookup and deferred view counting
 * [POS]: public property detail route; metadata and page share one cached request so each navigation performs one property read
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { cache, Suspense } from "react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { recordPropertyView } from "@/lib/services/view-counter";
import { PUBLIC_PROPERTY_STATUSES, toPublicProperty, toPublicAgent } from "@/lib/services/public-property";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import type { MapMarker } from "@/components/map/map-view";
import { formatRM, formatSqft, parseList } from "@/lib/core/format";
import { PropertyGallery } from "./_components/property-gallery";
import { AgentCard, type AgentCardInfo } from "./_components/agent-card";
import { KeyFacts } from "./_components/key-facts";
import { ThreeViewer, type ThreeVariant } from "./_components/three-viewer";
import { MortgageEstimate } from "./_components/mortgage-estimate";
import { PriceIntelligence } from "./_components/price-intelligence";
import { PropertyHeader } from "./_components/property-header";
import { LocationSection } from "./_components/location-section";
import { LocationIntelligence, LocationIntelligenceSkeleton } from "./_components/location-intelligence";
import { PriceIntelSkeleton, SimilarSkeleton } from "./_components/detail-skeletons";
import { SimilarSection } from "./_components/similar-section";
import type { Amenity } from "./_components/property-detail-types";

const LANDED_TYPES = new Set(["TERRACE", "SEMI_DETACHED", "BUNGALOW", "TOWNHOUSE"]);

const getPropertyDetail = cache(
  cachedPublicQuery(
    async (slug: string) => {
      const property = await db.property.findUnique({
        where: { slug, status: { in: [...PUBLIC_PROPERTY_STATUSES] } },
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
              licenseVerificationStatus: true,
              licenseVerificationExpiresAt: true,
              licenseVerifiedAt: true,
            },
          },
        },
      });
      if (!property) return null;
      const publicProperty = toPublicProperty(property);
      const publicAgent = property.agent
        ? toPublicAgent(property.agent)
        : null;
      return { ...publicProperty, agent: publicAgent };
    },
    ["public-property-detail"],
    { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.properties] },
  ),
);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const property = await getPropertyDetail(slug);
  if (!property) return { title: "Property not found" };

  const summary = `${property.bedrooms} bed, ${property.bathrooms} bath, ${formatSqft(property.builtUp)} ${
    property.area?.name ? `in ${property.area.name}` : property.address
  }. ${property.listingType === "SALE" ? `Asking ${formatRM(property.price)}.` : `${formatRM(property.price)}/month.`}`;

  const images = parseList<string>(property.images);
  return {
    title: property.title,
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

  const property = await getPropertyDetail(slug);
  if (!property) notFound();

  // View counter for the page render (API route counts its own calls too); admin/agent dashboards only.
  after(() => recordPropertyView(property.id));

  const images = parseList<string>(property.images);
  const isRent = property.listingType === "RENT";
  const isPriceReduced = property.originalPrice != null && property.originalPrice > property.price;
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
    name: property.agent?.name ?? property.agentName ?? "PropertyZentra Listings",
    agency: property.agent?.agency ?? property.agency,
    license: property.agent?.license ?? null,
    phone: property.agent?.phone ?? property.agentPhone,
    email: property.agent?.email ?? property.agentEmail,
    avatar: property.agent?.avatar ?? null,
    verified: property.agent?.verified ?? false,
    verifiedAt: property.agent?.verifiedAt ?? null,
    agentUnavailable: Boolean(property.agent && !property.agent.verified),
    closed: property.status === "SOLD" || property.status === "RENTED",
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
          <PropertyHeader
            property={property}
            closedBanner={closedBanner}
            isRent={isRent}
            isPriceReduced={isPriceReduced}
            psf={psf}
          />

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
                {facilities.map((facility) => (
                  <li
                    key={facility}
                    className="rounded-full border bg-background px-3 py-1.5 text-xs font-normal text-foreground/90"
                  >
                    {facility}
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

          <LocationSection markers={markers} amenities={amenities} traffic />

          {lat != null && lng != null && (
            <section aria-labelledby="traffic">
              <h2 id="traffic" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
                Traffic &amp; surroundings
              </h2>
              <Suspense fallback={<LocationIntelligenceSkeleton />}>
                <LocationIntelligence
                  lat={lat}
                  lng={lng}
                  areaCentre={
                    property.area
                      ? { lat: property.area.latitude, lng: property.area.longitude, name: property.area.name }
                      : null
                  }
                />
              </Suspense>
            </section>
          )}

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
