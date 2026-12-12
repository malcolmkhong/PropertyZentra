/** Property detail "Location & neighbourhood" section: amenity map with legend and nearby transit/shopping cards. */
import { ShoppingBag, TrainFront } from "lucide-react";
import type { MapMarker } from "@/components/map/map-view";
import { MARKER_KIND_STYLE, type MarkerKind } from "@/components/map/marker-kinds";
import { PropertyMap } from "./property-map";
import { AMENITY_KINDS } from "./property-detail-types";
import type { Amenity, AreaAmenities } from "./property-detail-types";

const MAP_LEGEND: { kind: MarkerKind; legend: string }[] = [{ kind: "property", legend: "Property" }, ...AMENITY_KINDS];

export function LocationSection({
  markers,
  amenities,
  traffic = false,
}: {
  markers: MapMarker[];
  amenities: AreaAmenities | null;
  /** show TomTom's live traffic layers on the map */
  traffic?: boolean;
}) {
  return (
    <section aria-labelledby="location">
      <h2 id="location" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
        Location &amp; neighbourhood
      </h2>
      <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
        <PropertyMap markers={markers} traffic={traffic} />
        <div className="border-t px-4 py-3">
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
            {MAP_LEGEND.map((item) => (
              <li key={item.kind} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: MARKER_KIND_STYLE[item.kind].color }}
                />
                {item.legend}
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
          renderMeta={(amenity) => amenity.type}
        />
        <NearbyCard
          icon={ShoppingBag}
          title="Shopping nearby"
          items={amenities?.shopping ?? []}
        />
      </div>
    </section>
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
  renderMeta?: (amenity: Amenity) => string | undefined;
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
          {items.map((amenity) => {
            const meta = [renderMeta?.(amenity), amenity.distanceKm != null ? `${amenity.distanceKm} km` : null]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={amenity.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate text-foreground/90">{amenity.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
