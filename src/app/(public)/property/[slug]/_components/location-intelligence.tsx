/**
 * Location intelligence for a listing (server component): live traffic around
 * the property, the drive to the area centre and the everyday essentials close
 * by. All of it comes from the server-side TomTom cache.
 *
 * The caveat travels with the numbers: TomTom describes speeds and delays, not
 * how many vehicles use a road, and its historical traffic volume product does
 * not cover Malaysia.
 */
import { Car, Hospital, ShoppingBasket, School, TriangleAlert, TrafficCone } from "lucide-react";
import { getPropertyIntelligence, type PropertyIntelligence } from "@/lib/map/property-intelligence";
import type { TrafficLevel } from "@/lib/map/traffic-level";

const TRAFFIC_COPY: Record<TrafficLevel, { label: string; tone: string }> = {
  "free-flow": { label: "Traffic is flowing freely", tone: "text-emerald-700" },
  moderate: { label: "Traffic is moving, with some slow spots", tone: "text-amber-700" },
  heavy: { label: "Traffic is slow around here", tone: "text-red-700" },
  unknown: { label: "Live traffic data is not available for this spot", tone: "text-muted-foreground" },
};

function minutes(value: number | null): string {
  if (value == null) return "—";
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export async function LocationIntelligence({
  lat,
  lng,
  areaCentre,
}: {
  lat: number;
  lng: number;
  areaCentre?: { lat: number; lng: number; name: string } | null;
}) {
  let data: PropertyIntelligence | null = null;
  try {
    data = await getPropertyIntelligence({ lat, lng, areaCentre: areaCentre ?? null });
  } catch {
    // No TomTom key, or TomTom is down — the section simply does not appear.
    data = null;
  }
  if (!data) return null;

  const traffic = TRAFFIC_COPY[data.traffic.level];
  const essentials = [
    { icon: ShoppingBasket, label: "Groceries", places: data.essentials.groceries },
    { icon: Hospital, label: "Healthcare", places: data.essentials.healthcare },
    { icon: School, label: "Education", places: data.essentials.education },
  ].filter((group) => group.places.length > 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <TrafficCone className="h-4 w-4 text-bronze-dark" aria-hidden />
            Traffic right now
          </h3>
          <p className={`mt-2 text-sm font-medium ${traffic.tone}`}>{traffic.label}</p>
          {data.traffic.roads.length > 0 ? (
            <ul className="mt-3 space-y-1.5">
              {data.traffic.roads.slice(0, 4).map((road, index) => (
                <li key={`${road.name ?? "road"}-${index}`} className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate text-foreground/85">{road.name ?? "Unnamed road"}</span>
                  <span className="shrink-0">
                    {road.closed
                      ? "Closed"
                      : road.currentSpeed != null
                        ? `${Math.round(road.currentSpeed)} km/h`
                        : "—"}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {data.incidents.count > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              {data.incidents.count} traffic incident{data.incidents.count === 1 ? "" : "s"} within about 3 km.
            </p>
          ) : null}
        </div>

        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Car className="h-4 w-4 text-bronze-dark" aria-hidden />
            Getting around
          </h3>
          {data.access ? (
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">Drive to {data.access.destinationName ?? "the area centre"}</dt>
                <dd className="font-medium text-foreground">{minutes(data.access.travelTimeMinutes)}</dd>
              </div>
              {data.access.distanceKm != null ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Distance</dt>
                  <dd className="font-medium text-foreground">{data.access.distanceKm.toFixed(1)} km</dd>
                </div>
              ) : null}
              {data.access.trafficDelayMinutes != null && data.access.trafficDelayMinutes > 0 ? (
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Delay from traffic</dt>
                  <dd className="font-medium text-foreground">{minutes(data.access.trafficDelayMinutes)}</dd>
                </div>
              ) : null}
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Drive times are not available for this listing.</p>
          )}
          {essentials.length > 0 ? (
            <ul className="mt-3 space-y-2 border-t pt-3">
              {essentials.map((group) => (
                <li key={group.label} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <group.icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze-dark" aria-hidden />
                  <span>
                    <span className="font-medium text-foreground">{group.label}: </span>
                    {group.places.slice(0, 3).map((place) => place.name).filter(Boolean).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <p className="flex items-start gap-2 text-xs text-muted-foreground/80">
        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{data.caveat}</span>
      </p>
    </div>
  );
}

/** Small skeleton shown while the section streams in. */
export function LocationIntelligenceSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="h-40 animate-pulse rounded-lg border bg-card" />
      <div className="h-40 animate-pulse rounded-lg border bg-card" />
    </div>
  );
}
