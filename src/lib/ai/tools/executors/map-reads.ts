/**
 * Map / location intelligence reads — live traffic around an area or a listing,
 * drive time to the area centre, and nearby essentials.
 *
 * Uses the cached, server-side TomTom service so the assistant can answer map
 * questions from real data instead of guessing. Every answer carries the same
 * caveat the property page shows: these are probe speeds and delays, not vehicle
 * counts, and Malaysia has no TomTom historical traffic volume.
 */
import { db } from "@/lib/core/db";
import { PUBLIC_PROPERTY_STATUSES } from "@/lib/services/public-property";
import { trafficLevelFromRatio } from "@/lib/map/traffic-level";
import type { PropertyIntelligence } from "@/lib/map/property-intelligence";
import { getPropertyIntelligence } from "@/lib/map/property-intelligence";
import { geocodePlace, getRoute } from "@/lib/map/tomtom/services";
import { argNumber, argText, rejectUnknownArgs, resolveArea } from "./shared";
import type { ExecutorMap, ToolArgs, ToolContext } from "./types";

const LEVEL_TEXT: Record<PropertyIntelligence["traffic"]["level"], string> = {
  "free-flow": "flowing freely",
  moderate: "moving, with some slow spots",
  heavy: "slow",
  unknown: "not available for this spot",
};

const pct = (ratio: number | null) => (ratio == null ? "unknown" : `${Math.round(ratio * 100)}% of free-flow speed`);
const minutes = (value: number | null | undefined) =>
  value == null ? "not available" : value < 60 ? `${value} min` : `${Math.floor(value / 60)} hr ${value % 60} min`;

/** Pure formatting, shared by the executor and its tests. */
export function locationIntelligenceSummary(label: string, intel: PropertyIntelligence): string {
  const roads = intel.traffic.roads.slice(0, 3).map((road) =>
    road.closed ? `${road.name ?? "road"}: closed` : `${road.name ?? road.roadClass ?? "road"}: ${road.currentSpeed ?? "?"} km/h`,
  );
  const names = (places: { name: string | null }[]) => places.slice(0, 3).map((place) => place.name).filter(Boolean).join(", ") || "none found";
  return [
    `${label}: traffic is ${LEVEL_TEXT[intel.traffic.level]} (${pct(intel.traffic.averageSpeedRatio)}).`,
    roads.length > 0 ? `Roads: ${roads.join("; ")}.` : "",
    `${intel.incidents.count} traffic incident(s) within about 3 km.`,
    intel.access ? `Drive to ${intel.access.destinationName ?? "the area centre"}: ${minutes(intel.access.travelTimeMinutes)} over ${intel.access.distanceKm?.toFixed(1) ?? "?"} km${(intel.access.trafficDelayMinutes ?? 0) > 0 ? `, ${minutes(intel.access.trafficDelayMinutes)} delay` : ""}.` : "Drive time not available.",
    `Nearby: groceries — ${names(intel.essentials.groceries)}; healthcare — ${names(intel.essentials.healthcare)}; education — ${names(intel.essentials.education)}.`,
    intel.caveat,
  ].filter(Boolean).join(" ");
}

/** Pure table for the chat UI; the generic data-table renders it. */
export function locationIntelligenceTable(intel: PropertyIntelligence) {
  const roadRows = intel.traffic.roads.slice(0, 6).map((road) => [
    road.name ?? road.roadClass ?? "Road",
    road.currentSpeed == null ? "—" : `${Math.round(road.currentSpeed)} km/h`,
    road.speedRatio == null ? "—" : pct(road.speedRatio),
    road.closed ? "Yes" : "No",
  ]);
  return {
    columns: ["Road / item", "Detail", "Speed / value", "Note"],
    rows: [
      ...roadRows,
      ["Traffic level", intel.traffic.level, pct(intel.traffic.averageSpeedRatio), "live probe speeds"],
      ["Incidents near point", intel.incidents.count, "within ~3 km", intel.incidents.items.slice(0, 2).map((item) => item.type).filter(Boolean).join(", ") || "—"],
      ...(intel.access
        ? [["Drive to area centre", intel.access.destinationName ?? "area centre", minutes(intel.access.travelTimeMinutes), `${intel.access.distanceKm?.toFixed(1) ?? "?"} km`]]
        : []),
      ["Groceries nearby", intel.essentials.groceries.slice(0, 3).map((place) => place.name).filter(Boolean).join(", ") || "none found", "", ""],
      ["Healthcare nearby", intel.essentials.healthcare.slice(0, 3).map((place) => place.name).filter(Boolean).join(", ") || "none found", "", ""],
      ["Education nearby", intel.essentials.education.slice(0, 3).map((place) => place.name).filter(Boolean).join(", ") || "none found", "", ""],
      ["Data caveat", "speeds/delays, not vehicle counts", "no Malaysia volume", "TomTom probe data"],
    ] as (string | number)[][],
  };
}

/** Straight-line distance in km between two WGS84 points (haversine). */
export function straightLineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

/** Pure summary for the two-place distance tool. */
export function distanceSummary(
  from: { label: string; lat: number; lng: number },
  to: { label: string; lat: number; lng: number },
  route: { distanceKm: number; travelTimeSeconds: number; trafficDelaySeconds: number; arrivalTime: string | null } | null,
): string {
  const line = straightLineKm(from, to).toFixed(2);
  const coords = (p: { label: string; lat: number; lng: number }) => `${p.label} (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})`;
  if (!route) {
    return `${coords(from)} → ${coords(to)}: straight-line ${line} km. No road route is available between these points.`;
  }
  const mins = Math.round(route.travelTimeSeconds / 60);
  const delay = route.trafficDelaySeconds > 0 ? `, including ${Math.round(route.trafficDelaySeconds / 60)} min traffic delay` : "";
  return `${coords(from)} → ${coords(to)}: straight-line ${line} km; driving ${route.distanceKm.toFixed(2)} km, about ${mins} min${delay}. Road distance comes from TomTom routing; straight-line is calculated from the resolved coordinates.`;
}

async function resolveEndpoint(ref: string) {
  const area = await resolveArea(ref);
  if (area) return { label: area.name, lat: area.latitude, lng: area.longitude, link: `/areas/${area.slug}` };
  const property = await db.property.findFirst({
    where: { status: { in: [...PUBLIC_PROPERTY_STATUSES] }, OR: [{ id: ref }, { slug: ref }, { title: { contains: ref } }] },
    select: { id: true, slug: true, title: true, latitude: true, longitude: true, area: { select: { latitude: true, longitude: true } } },
  });
  if (property) {
    const lat = property.latitude ?? property.area?.latitude;
    const lng = property.longitude ?? property.area?.longitude;
    if (lat != null && lng != null) return { label: property.title, lat, lng, link: `/property/${property.slug}` };
  }
  const place = await geocodePlace(ref);
  if (place) return { label: place.label, lat: place.lat, lng: place.lng, link: "/areas" };
  throw new Error(`"${ref}" could not be resolved — pass an area, listing, road/address, or lat,lng`);
}

async function locate(args: ToolArgs) {
  const areaRef = argText(args, "area");
  const propertyRef = argText(args, "property");
  const placeRef = argText(args, "place");
  const lat = argNumber(args, "lat");
  const lng = argNumber(args, "lng");

  if (areaRef) {
    const area = await resolveArea(areaRef);
    if (!area) throw new Error(`Area "${areaRef}" not found — pass an area id, slug or exact name`);
    return {
      label: area.name,
      point: { lat: area.latitude, lng: area.longitude },
      areaCentre: { lat: area.latitude, lng: area.longitude, name: area.name },
      link: `/areas/${area.slug}`,
    };
  }
  if (propertyRef) {
    const property = await db.property.findFirst({
      where: { status: { in: [...PUBLIC_PROPERTY_STATUSES] }, OR: [{ id: propertyRef }, { slug: propertyRef }, { title: { contains: propertyRef } }] },
      select: { id: true, slug: true, title: true, latitude: true, longitude: true, area: { select: { id: true, slug: true, name: true, latitude: true, longitude: true } } },
    });
    if (!property) throw new Error(`Listing "${propertyRef}" not found — pass a listing id, slug or title`);
    const latValue = property.latitude ?? property.area?.latitude;
    const lngValue = property.longitude ?? property.area?.longitude;
    if (latValue == null || lngValue == null) throw new Error(`"${property.title}" has no location on record`);
    return {
      label: property.title,
      point: { lat: latValue, lng: lngValue },
      areaCentre: property.area
        ? { lat: property.area.latitude, lng: property.area.longitude, name: property.area.name }
        : null,
      link: `/property/${property.slug}`,
    };
  }
  if (placeRef) {
    const place = await geocodePlace(placeRef);
    if (!place) throw new Error(`Place "${placeRef}" could not be located`);
    return { label: place.label, point: { lat: place.lat, lng: place.lng }, areaCentre: null, link: "/areas" };
  }
  if (lat != null && lng != null) {
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) throw new Error("lat must be -90..90 and lng -180..180");
    return { label: `${lat.toFixed(3)}, ${lng.toFixed(3)}`, point: { lat, lng }, areaCentre: null, link: "/areas" };
  }
  throw new Error("Pass area (id/slug/name), property (id/slug/title), place (road/area/address text), or lat + lng");
}

export const mapReadExecutors: ExecutorMap = {
  async area_traffic_get(args: ToolArgs, _ctx: ToolContext) {
    rejectUnknownArgs(args, ["area", "property", "place", "lat", "lng"]);
    const place = await locate(args);
    const intel = await getPropertyIntelligence({
      lat: place.point.lat,
      lng: place.point.lng,
      areaCentre: place.areaCentre,
    });
    return {
      summary: locationIntelligenceSummary(place.label, intel),
      table: locationIntelligenceTable(intel),
      link: place.link,
    };
  },

  async distance_get(args: ToolArgs, _ctx: ToolContext) {
    rejectUnknownArgs(args, ["from", "to"]);
    const fromRef = argText(args, "from");
    const toRef = argText(args, "to");
    if (!fromRef || !toRef) throw new Error("from and to are required — each can be an area, listing, road/address, or lat,lng");
    const [from, to] = await Promise.all([resolveEndpoint(fromRef), resolveEndpoint(toRef)]);
    const route = await getRoute({ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng });
    return {
      summary: distanceSummary(from, to, route),
      table: {
        columns: ["Measure", "Value", "From", "To"],
        rows: [
          ["Straight-line distance (km)", Number(straightLineKm(from, to).toFixed(2)), `${from.label} (${from.lat.toFixed(4)}, ${from.lng.toFixed(4)})`, `${to.label} (${to.lat.toFixed(4)}, ${to.lng.toFixed(4)})`],
          ["Driving distance (km)", route.distanceKm, "TomTom road route", "TomTom road route"],
          ["Drive time (min)", Math.round(route.travelTimeSeconds / 60), "traffic included", "traffic included"],
          ["Traffic delay (min)", Math.round(route.trafficDelaySeconds / 60), "0 when no delay", "0 when no delay"],
          ["Arrival time", route.arrivalTime ?? "—", "departure: now", "departure: now"],
        ] as (string | number)[][],
      },
      link: from.link,
    };
  },
};
