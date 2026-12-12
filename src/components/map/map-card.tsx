"use client";

import dynamic from "next/dynamic";
import type { MapMarker } from "@/components/map/map-view";
import { Skeleton } from "@/components/ui/skeleton";

const MapView = dynamic(() => import("@/components/map/map-view"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none border-0" />,
});

/**
 * Client island for server pages: a bordered card holding the MapLibre map, fitted to its
 * markers. `radiusKm` draws a radius circle around `center` (area detail page).
 */
export function MapCard({
  markers,
  center,
  zoom,
  height,
  radiusKm,
}: {
  markers: MapMarker[];
  center?: [number, number];
  zoom: number;
  height: number;
  radiusKm?: number;
}) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-sm" style={{ height: `${height}px` }}>
      <MapView
        markers={markers}
        center={center}
        zoom={zoom}
        height="100%"
        fitMarkers
        radiusKm={radiusKm}
        radiusCenter={radiusKm ? center : undefined}
      />
    </div>
  );
}
