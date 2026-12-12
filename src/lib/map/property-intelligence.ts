/**
 * Property-centred map intelligence.
 *
 * One call that answers the questions a buyer asks about a listing's location:
 * - what is the traffic like on the roads around it right now
 * - what incidents are close by
 * - how long the drive to the area centre is
 * - which everyday essentials are close by
 *
 * Everything is fetched on the server through the TomTom cache, so a visitor
 * never waits on a third-party API and repeated views cost nothing.
 *
 * IMPORTANT — what these numbers are and are not:
 * TomTom's Malaysian data describes SPEEDS and DELAYS, not how many vehicles use
 * a road. No traffic volume figure is produced here; see `TRAFFIC_DATA_CAVEAT`.
 */
import {
  MALAYSIA_VOLUME_COVERAGE,
  TRAFFIC_DATA_CAVEAT,
  getRoute,
  getTrafficFlow,
  getTrafficIncidents,
  searchPlaces,
  type Place,
  type RouteResult,
} from "./tomtom/services";
import { cachedTomTom } from "./tomtom/server";
import { trafficLevelFromRatio, type TrafficLevel } from "./traffic-level";

export { trafficLevelFromRatio };
export type { TrafficLevel };
/** Kept for consumers that used these types through this module. */
export type { TrafficFlow, TrafficIncidents } from "./tomtom/services";

/** Half-width of the box searched for incidents around a property (km). */
const INCIDENT_BOX_KM = 3;

export type NearbyEssentials = {
  groceries: Place[];
  healthcare: Place[];
  education: Place[];
};

export type PropertyIntelligence = {
  /** the point the data was gathered around */
  point: { lat: number; lng: number };
  traffic: {
    level: TrafficLevel;
    /** average current speed as a share of free-flow speed (1 = free flow) */
    averageSpeedRatio: number | null;
    /** roads with live speeds, most congested first */
    roads: {
      name: string | null;
      roadClass: string | null;
      currentSpeed: number | null;
      freeFlowSpeed: number | null;
      speedRatio: number | null;
      closed: boolean;
    }[];
    segmentsReported: number;
  };
  incidents: {
    count: number;
    items: { type: string | null; severity: string | null; description: string | null; roadName: string | null }[];
  };
  /** drive to the area centre */
  access: {
    destinationName: string | null;
    distanceKm: number | null;
    travelTimeMinutes: number | null;
    trafficDelayMinutes: number | null;
  } | null;
  essentials: NearbyEssentials;
  caveat: string;
  /** true when TomTom has historical traffic volume for this country */
  historicalVolumeAvailable: boolean;
  fetchedAt: string;
  /** true when every answer came from the cache */
  fromCache: boolean;
};

function bboxAround(lat: number, lng: number, km: number) {
  const latDelta = km / 110.574;
  const lngDelta = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  return {
    west: lng - lngDelta,
    south: lat - latDelta,
    east: lng + lngDelta,
    north: lat + latDelta,
  };
}

function pickEssentials(places: Place[]): NearbyEssentials {
  const byCategory = (needles: string[]) =>
    places.filter((place) => {
      const haystack = `${place.category ?? ""} ${place.name ?? ""}`.toLowerCase();
      return needles.some((needle) => haystack.includes(needle));
    });
  return {
    groceries: byCategory(["supermarket", "grocery", "convenience", "market", "grocer"]),
    healthcare: byCategory(["hospital", "clinic", "pharmacy", "doctor", "medical"]),
    education: byCategory(["school", "kindergarten", "college", "university"]),
  };
}

/**
 * Gather the location intelligence for one property.
 * `areaCentre` is the destination the drive time is measured to (usually the
 * area the listing sits in); when it is missing, no drive time is reported.
 *
 * The whole bundle is cached as one entry, so a page view reads one row
 * instead of asking TomTom six questions.
 */
export async function getPropertyIntelligence(input: {
  lat: number;
  lng: number;
  areaCentre?: { lat: number; lng: number; name: string } | null;
}): Promise<PropertyIntelligence> {
  const { lat, lng } = input;
  const scope = `property:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const result = await cachedTomTom<PropertyIntelligence>(
    "PROPERTY_INTELLIGENCE",
    scope,
    { lat, lng, areaCentre: input.areaCentre ?? null },
    () => collectPropertyIntelligence(input),
  );
  return { ...result.data, fromCache: !result.fresh };
}

async function collectPropertyIntelligence(input: {
  lat: number;
  lng: number;
  areaCentre?: { lat: number; lng: number; name: string } | null;
}): Promise<PropertyIntelligence> {
  const { lat, lng } = input;

  const [flow, incidents, route, essentials] = await Promise.all([
    getTrafficFlow(lat, lng),
    getTrafficIncidents(bboxAround(lat, lng, INCIDENT_BOX_KM)),
    input.areaCentre
      ? getRoute({ lat, lng }, { lat: input.areaCentre.lat, lng: input.areaCentre.lng })
      : Promise.resolve(null),
    Promise.all([
      searchPlaces("supermarket", { lat, lng }, 8),
      searchPlaces("clinic hospital pharmacy", { lat, lng }, 8),
      searchPlaces("school", { lat, lng }, 6),
    ]),
  ]);

  const roads = flow.segments
    .filter((segment) => segment.speedRatio != null || segment.currentSpeed != null)
    .sort((a, b) => (a.speedRatio ?? 2) - (b.speedRatio ?? 2))
    .slice(0, 6)
    .map((segment) => ({
      name: segment.roadClass,
      roadClass: segment.roadClass,
      currentSpeed: segment.currentSpeed,
      freeFlowSpeed: segment.freeFlowSpeed,
      speedRatio: segment.speedRatio,
      closed: segment.roadClosure,
    }));

  const allPlaces = [...essentials[0].places, ...essentials[1].places, ...essentials[2].places];

  return {
    point: { lat, lng },
    traffic: {
      level: trafficLevelFromRatio(flow.averageSpeedRatio),
      averageSpeedRatio: flow.averageSpeedRatio,
      roads,
      segmentsReported: flow.segments.length,
    },
    incidents: {
      count: incidents.incidents.length,
      items: incidents.incidents.slice(0, 5).map((incident) => ({
        type: incident.type,
        severity: incident.severity,
        description: incident.description,
        roadName: incident.roadName,
      })),
    },
    access: route
      ? {
          destinationName: input.areaCentre?.name ?? null,
          distanceKm: route.distanceKm,
          travelTimeMinutes: Math.round(route.travelTimeSeconds / 60),
          trafficDelayMinutes: route.trafficDelaySeconds > 0 ? Math.round(route.trafficDelaySeconds / 60) : 0,
        }
      : null,
    essentials: pickEssentials(allPlaces),
    caveat: TRAFFIC_DATA_CAVEAT,
    historicalVolumeAvailable: MALAYSIA_VOLUME_COVERAGE,
    fetchedAt: new Date().toISOString(),
    fromCache: false,
  };
}

/** Re-exported so callers can label a route result without importing the service module. */
export type { RouteResult };
