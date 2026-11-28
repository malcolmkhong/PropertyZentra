"use client";

import dynamic from "next/dynamic";
import type { MapMarker } from "@/components/map/map-view";
import { Skeleton } from "@/components/ui/skeleton";

const MapView = dynamic(() => import("@/components/map/map-view"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none border-0" />,
});

/**
 * Client island for the area detail map: area marker, amenity markers and the
 * 1.5 km radius circle around the area centre.
 */
export function AreaMapIsland({
  markers,
  center,
  zoom = 14,
  radiusKm = 1.5,
  height = 420,
}: {
  markers: MapMarker[];
  center: [number, number];
  zoom?: number;
  radiusKm?: number;
  height?: number;
}) {
  return (
    <div
      className="overflow-hidden rounded-lg border bg-card shadow-sm"
      style={{ height: typeof height === "number" ? `${height}px` : height }}
    >
      <MapView
        markers={markers}
        center={center}
        zoom={zoom}
        height="100%"
        fitMarkers
        radiusKm={radiusKm}
        radiusCenter={center}
      />
    </div>
  );
}
