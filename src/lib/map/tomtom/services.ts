/**
 * TomTom data services — traffic activity, routing / travel time and place
 * search.
 *
 * Everything here runs on the server, through the cache in `server.ts`, so a
 * visitor never triggers a third-party call.
 *
 * IMPORTANT — what these numbers are and are not:
 * - Traffic flow and incident data describe SPEEDS and DELAYS on named roads.
 * - TomTom's Historical Traffic Volume product does not cover Malaysia, so no
 *   volume figure is ever produced or shown for Malaysian areas.
 *   `MALAYSIA_VOLUME_COVERAGE` records that and every consumer must show the
 *   matching caveat.
 *
 * Endpoints (verified against the live API):
 * - Flow Segment Data v4: `/traffic/services/4/flowSegmentData/{style}/{zoom}/json`
 *   — the road fragment closest to a point, with current vs free-flow speed.
 * - Incident Details v5: `/traffic/services/5/incidentDetails?bbox=…`
 * - Routing v1: `/routing/1/calculateRoute/{from}:{to}/json?traffic=true`
 * - Search v2: `/search/2/search/{query}.json`
 */
import { cachedTomTom, tomtomFetch, type TomTomCacheKind } from "./server";

/** TomTom's Historical Traffic Volume does not cover Malaysia. */
export const MALAYSIA_VOLUME_COVERAGE = false;

/** The caveat text shown wherever traffic data is presented. */
export const TRAFFIC_DATA_CAVEAT =
  "Traffic data comes from TomTom probe measurements of speed and travel time. It is not a vehicle count, and TomTom does not publish historical traffic volume for Malaysia.";

const APP_TIME_ZONE = "Asia/Kuala_Lumpur";

/** TomTom functional road classes (FRC), from the most important road down. */
const ROAD_CLASS_LABELS: Record<string, string> = {
  FRC0: "Motorway",
  FRC1: "Trunk road",
  FRC2: "Primary road",
  FRC3: "Secondary road",
  FRC4: "Tertiary road",
  FRC5: "Residential road",
  FRC6: "Service road",
  FRC7: "Other road",
};

/** TomTom incident categories, by their numeric icon category. */
const INCIDENT_LABELS: Record<number, string> = {
  1: "Accident",
  2: "Roadworks",
  3: "Road closed",
  4: "Roadworks",
  5: "Road closed",
  6: "Lane restriction",
  7: "Weather hazard",
  8: "Traffic jam",
  9: "Traffic jam",
  10: "Traffic jam",
  11: "Traffic incident",
  12: "Traffic incident",
  13: "Traffic incident",
  14: "Traffic incident",
  15: "Traffic incident",
  16: "Traffic incident",
  17: "Traffic incident",
  18: "Traffic incident",
  19: "Traffic incident",
  20: "Traffic incident",
};

/** One road fragment near a point, with its live speeds. */
export type TrafficFlowSegment = {
  roadClass: string | null;
  /** current speed in km/h */
  currentSpeed: number | null;
  /** free-flow speed in km/h */
  freeFlowSpeed: number | null;
  /** currentSpeed / freeFlowSpeed — 1 = free flow, 0 = standstill */
  speedRatio: number | null;
  /** TomTom's own confidence in this segment */
  confidence: number | null;
  /** road closed */
  roadClosure: boolean;
  /** midpoint of the fragment */
  lat: number | null;
  lng: number | null;
  /** full road fragment, GeoJSON order [lng, lat] — used to draw traffic lines */
  coordinates: [number, number][];
};

export type TrafficFlow = {
  /** the point the flow was requested around */
  point: { lat: number; lng: number };
  segments: TrafficFlowSegment[];
  /** count of segments TomTom is confident about */
  confidentSegments: number;
  /** average speed ratio across the confident segments (1 = free flow) */
  averageSpeedRatio: number | null;
  fetchedAt: string;
  /** true when the numbers come from the cache */
  fromCache: boolean;
  caveat: string;
};

type RawFlowSegment = {
  frc?: string;
  currentSpeed?: number;
  freeFlowSpeed?: number;
  confidence?: number;
  roadClosure?: boolean;
  coordinates?: { coordinate?: { latitude?: number; longitude?: number }[] };
};

/** Offsets (in degrees) sampled around a point for business/AI summaries. */
const FLOW_SAMPLE_OFFSETS: [number, number][] = [
  [0, 0],
  [0.006, 0],
  [-0.006, 0],
  [0, 0.007],
  [0, -0.007],
  [0.005, 0.005],
  [-0.005, -0.005],
  [0.005, -0.005],
  [-0.005, 0.005],
];

function normalizeFlowSegment(raw: RawFlowSegment): TrafficFlowSegment {
  const current = typeof raw.currentSpeed === "number" ? raw.currentSpeed : null;
  const freeFlow = typeof raw.freeFlowSpeed === "number" && raw.freeFlowSpeed > 0 ? raw.freeFlowSpeed : null;
  const ratio = current !== null && freeFlow !== null ? Math.min(1, Math.max(0, current / freeFlow)) : null;
  const points = raw.coordinates?.coordinate ?? [];
  const coordinates = points
    .filter((point) => typeof point.latitude === "number" && typeof point.longitude === "number")
    .map((point) => [point.longitude as number, point.latitude as number] as [number, number]);
  const mid = points.length > 0 ? points[Math.floor(points.length / 2)] : undefined;
  return {
    roadClass: raw.frc ? (ROAD_CLASS_LABELS[raw.frc] ?? raw.frc) : null,
    currentSpeed: current,
    freeFlowSpeed: freeFlow,
    speedRatio: ratio,
    confidence: typeof raw.confidence === "number" ? raw.confidence : null,
    roadClosure: raw.roadClosure === true,
    lat: mid?.latitude ?? null,
    lng: mid?.longitude ?? null,
    coordinates,
  };
}

/**
 * Fetch live flow from TomTom, without the generic MapCache. The map's own
 * demand-driven cache in `traffic-feed.ts` owns freshness for map traffic.
 */
export async function loadTrafficFlow(lat: number, lng: number): Promise<TrafficFlow> {
  const samples = await Promise.all(
    FLOW_SAMPLE_OFFSETS.map(async ([dLat, dLng]) => {
      try {
        const raw = await tomtomFetch<{ flowSegmentData?: RawFlowSegment }>(
          `/traffic/services/4/flowSegmentData/relative/15/json`,
          {
            query: {
              point: `${(lat + dLat).toFixed(5)},${(lng + dLng).toFixed(5)}`,
              fields:
                "{frc,currentSpeed,freeFlowSpeed,confidence,roadClosure,coordinates{coordinate[]}}",
            },
          },
        );
        return raw.flowSegmentData ? normalizeFlowSegment(raw.flowSegmentData) : null;
      } catch {
        // One failed sample must not lose the whole answer.
        return null;
      }
    }),
  );

  const seen = new Set<string>();
  const segments = samples.filter((segment): segment is TrafficFlowSegment => segment != null).filter((segment) => {
    const key = `${segment.roadClass}|${segment.lat?.toFixed(3)}|${segment.lng?.toFixed(3)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const ratios = segments.map((segment) => segment.speedRatio).filter((ratio): ratio is number => ratio != null);

  return {
    point: { lat, lng },
    segments,
    confidentSegments: segments.filter((segment) => (segment.confidence ?? 0) >= 0.5).length,
    averageSpeedRatio: ratios.length > 0 ? ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length : null,
    fetchedAt: new Date().toISOString(),
    fromCache: false,
    caveat: TRAFFIC_DATA_CAVEAT,
  };
}

/**
 * Cached traffic activity for business/AI consumers. The interactive map uses
 * `traffic-feed.ts` instead so its 10-minute shared cache is the single owner.
 */
export async function getTrafficFlow(lat: number, lng: number): Promise<TrafficFlow> {
  const scope = `point:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const result = await cachedTomTom<TrafficFlow>(
    "TRAFFIC_FLOW" as TomTomCacheKind,
    scope,
    { lat, lng },
    () => loadTrafficFlow(lat, lng),
  );
  return { ...result.data, fromCache: !result.fresh };
}

/** A traffic incident on a road near the point. */
export type TrafficIncident = {
  id: string | null;
  /** human-readable incident type, e.g. "Accident" or "Roadworks" */
  type: string | null;
  severity: string | null;
  description: string | null;
  lat: number | null;
  lng: number | null;
  from: number | null;
  to: number | null;
  roadName: string | null;
};

export type TrafficIncidents = {
  incidents: TrafficIncident[];
  fetchedAt: string;
  fromCache: boolean;
  caveat: string;
};

type RawIncident = {
  id?: string;
  properties?: {
    iconCategory?: number;
    from?: string;
    to?: string;
    probabilityOfOccurrence?: string;
    numberOfReports?: number | null;
    lastReportTime?: string;
  };
  geometry?: { coordinates?: [number, number][] };
};

function incidentCenter(coordinates: [number, number][] | undefined): { lat: number; lng: number } | null {
  if (!coordinates || coordinates.length === 0) return null;
  const mid = coordinates[Math.floor(coordinates.length / 2)];
  return { lat: mid[1], lng: mid[0] };
}

/** Current traffic incidents inside a bounding box (west, south, east, north). */
export async function getTrafficIncidents(bbox: {
  west: number;
  south: number;
  east: number;
  north: number;
}): Promise<TrafficIncidents> {
  const scope = `bbox:${bbox.west.toFixed(3)},${bbox.south.toFixed(3)},${bbox.east.toFixed(3)},${bbox.north.toFixed(3)}`;
  const result = await cachedTomTom<TrafficIncidents>("TRAFFIC_INCIDENTS", scope, bbox, async () => {
    const raw = await tomtomFetch<{ incidents?: RawIncident[] }>("/traffic/services/5/incidentDetails", {
      query: {
        bbox: `${bbox.west},${bbox.south},${bbox.east},${bbox.north}`,
        fields:
          "{incidents{type,geometry{type,coordinates},properties{iconCategory,from,to,probabilityOfOccurrence,numberOfReports,lastReportTime}}}",
        language: "en-GB",
        timeValidityFilter: "present",
      },
    });
    return {
      incidents: (raw.incidents ?? []).map((incident) => {
        const category = incident.properties?.iconCategory;
        const center = incidentCenter(incident.geometry?.coordinates);
        return {
          id: incident.id ?? null,
          type: typeof category === "number" ? (INCIDENT_LABELS[category] ?? "Traffic incident") : null,
          severity: incident.properties?.probabilityOfOccurrence ?? null,
          description: null,
          lat: center?.lat ?? null,
          lng: center?.lng ?? null,
          from: incident.properties?.lastReportTime ? Date.parse(incident.properties.lastReportTime) : null,
          to: null,
          roadName: incident.properties?.from ?? incident.properties?.to ?? null,
        };
      }),
      fetchedAt: new Date().toISOString(),
      fromCache: false,
      caveat: TRAFFIC_DATA_CAVEAT,
    };
  });
  return { ...result.data, fromCache: !result.fresh };
}

/** One leg of a route. */
export type RouteLeg = {
  distanceKm: number;
  /** travel time in seconds, traffic included */
  travelTimeSeconds: number;
  /** extra seconds caused by traffic */
  trafficDelaySeconds: number;
  summary: string | null;
};

export type RouteResult = {
  distanceKm: number;
  travelTimeSeconds: number;
  trafficDelaySeconds: number;
  /** ISO arrival time when a departure time was given */
  arrivalTime: string | null;
  /** the road names the route follows */
  roadNames: string[];
  fetchedAt: string;
  fromCache: boolean;
  caveat: string;
};

type RawRoute = {
  routes?: {
    summary?: {
      lengthInMeters?: number;
      travelTimeInSeconds?: number;
      trafficDelayInSeconds?: number;
      departureTime?: string;
      arrivalTime?: string;
    };
    legs?: {
      summary?: {
        lengthInMeters?: number;
        travelTimeInSeconds?: number;
        trafficDelayInSeconds?: number;
      };
      points?: { summary?: string; points?: { latitude?: number; longitude?: number }[] };
    }[];
  }[];
};

function routeLegs(raw: RawRoute): { legs: RouteLeg[]; roadNames: string[] } {
  const route = raw.routes?.[0];
  const legs = (route?.legs ?? []).map((leg) => ({
    distanceKm: typeof leg.summary?.lengthInMeters === "number" ? Math.round(leg.summary.lengthInMeters / 10) / 100 : 0,
    travelTimeSeconds: typeof leg.summary?.travelTimeInSeconds === "number" ? Math.round(leg.summary.travelTimeInSeconds) : 0,
    trafficDelaySeconds: typeof leg.summary?.trafficDelayInSeconds === "number" ? Math.round(leg.summary.trafficDelayInSeconds) : 0,
    summary: leg.points?.summary ?? null,
  }));
  const roadNames = legs.map((leg) => leg.summary).filter((name): name is string => Boolean(name));
  return { legs, roadNames };
}

/** Travel time and traffic delay between two points (TomTom Routing). */
export async function getRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  options: { departureTime?: string } = {},
): Promise<RouteResult> {
  const scope = `route:${from.lat.toFixed(3)},${from.lng.toFixed(3)}:${to.lat.toFixed(3)},${to.lng.toFixed(3)}`;
  const result = await cachedTomTom<RouteResult>("ROUTE", scope, { from, to, departureTime: options.departureTime }, async () => {
    const raw = await tomtomFetch<RawRoute>(
      `/routing/1/calculateRoute/${from.lat},${from.lng}:${to.lat},${to.lng}/json`,
      { query: { traffic: true } },
    );
    const { legs, roadNames } = routeLegs(raw);
    const summary = raw.routes?.[0]?.summary;
    const distanceMeters = summary?.lengthInMeters ?? legs.reduce((sum, leg) => sum + leg.distanceKm * 1000, 0);
    return {
      distanceKm: Math.round(distanceMeters) / 1000,
      travelTimeSeconds: Math.round(summary?.travelTimeInSeconds ?? legs.reduce((sum, leg) => sum + leg.travelTimeSeconds, 0)),
      trafficDelaySeconds: Math.round(summary?.trafficDelayInSeconds ?? legs.reduce((sum, leg) => sum + leg.trafficDelaySeconds, 0)),
      arrivalTime: summary?.arrivalTime ?? null,
      roadNames,
      fetchedAt: new Date().toISOString(),
      fromCache: false,
      caveat: TRAFFIC_DATA_CAVEAT,
    };
  });
  return { ...result.data, fromCache: !result.fresh };
}

export type Place = {
  id: string | null;
  name: string | null;
  address: string | null;
  category: string | null;
  lat: number | null;
  lng: number | null;
  distanceKm: number | null;
};

export type PlaceSearch = {
  places: Place[];
  fetchedAt: string;
  fromCache: boolean;
};

type RawSearchResult = {
  id?: string;
  type?: string;
  /** distance in metres */
  dist?: number;
  poi?: { name?: string; categories?: string[]; classifications?: { names?: { name?: string }[] }[] };
  address?: {
    streetName?: string;
    municipality?: string;
    countrySubdivision?: string;
    countrySecondarySubdivision?: string;
  };
  position?: { lat?: number; lon?: number };
  entryPoints?: { entryPosition?: { lat?: number; lon?: number } }[];
};

function normalizePlace(raw: RawSearchResult): Place {
  const position = raw.entryPoints?.[0]?.entryPosition ?? raw.position;
  const address = raw.address;
  const addressText = [address?.streetName, address?.municipality, address?.countrySubdivision].filter(Boolean).join(", ");
  const category = raw.poi?.categories?.[0] ?? raw.poi?.classifications?.[0]?.names?.[0]?.name ?? raw.type ?? null;
  return {
    id: raw.id ?? null,
    name: raw.poi?.name ?? null,
    address: addressText || null,
    category,
    lat: position?.lat ?? null,
    lng: position?.lon ?? null,
    distanceKm: typeof raw.dist === "number" ? Math.round(raw.dist) / 1000 : null,
  };
}

/**
 * Resolve free text (a road, neighbourhood or address) to a point. Cached like
 * any other TomTom answer so repeated questions cost nothing.
 */
export async function geocodePlace(query: string): Promise<{ label: string; lat: number; lng: number } | null> {
  const text = query.trim();
  if (!text) return null;
  const result = await cachedTomTom<{ label: string; lat: number; lng: number } | null>(
    "SEARCH",
    `geocode:${text.toLowerCase()}`,
    { query: text },
    async () => {
      const raw = await tomtomFetch<{
        results?: { position?: { lat?: number; lon?: number }; address?: { streetName?: string; municipality?: string }; place?: { name?: string }; type?: string }[];
      }>("/search/2/geocode/" + encodeURIComponent(text) + ".json", { query: { limit: 1, countrySet: "MY" } });
      const first = raw.results?.[0];
      if (!first?.position?.lat || !first.position.lon) return null;
      return {
        label: first.place?.name ?? first.address?.streetName ?? first.address?.municipality ?? text,
        lat: first.position.lat,
        lng: first.position.lon,
      };
    },
  );
  return result.data;
}

/** Search for places around a point (TomTom Search). */
export async function searchPlaces(
  query: string,
  near: { lat: number; lng: number },
  limit = 8,
): Promise<PlaceSearch> {
  const scope = `search:${near.lat.toFixed(3)},${near.lng.toFixed(3)}`;
  const result = await cachedTomTom<PlaceSearch>("SEARCH", scope, { query, near, limit }, async () => {
    const raw = await tomtomFetch<{ results?: RawSearchResult[] }>(
      `/search/2/search/${encodeURIComponent(query)}.json`,
      { query: { lat: near.lat, lon: near.lng, limit, countrySet: "MY" } },
    );
    return {
      places: (raw.results ?? []).map(normalizePlace),
      fetchedAt: new Date().toISOString(),
      fromCache: false,
    };
  });
  return { ...result.data, fromCache: !result.fresh };
}

/** Time zone the platform reports Malaysia times in. */
export const TOMTOM_TIME_ZONE = APP_TIME_ZONE;
