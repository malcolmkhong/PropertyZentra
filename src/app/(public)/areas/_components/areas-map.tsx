"use client";

import dynamic from "next/dynamic";
import type { MapMarker } from "@/components/map/map-view";
import { Skeleton } from "@/components/ui/skeleton";

const MapView = dynamic(() => import("@/components/map/map-view"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none border-0" />,
});

/**
 * Client island wrapper for the areas discovery map (markers are precomputed server-side).
 */
export function AreasMap({
  markers,
  height = 380,
  center,
  zoom = 11,
}: {
  markers: MapMarker[];
  height?: number;
  center?: [number, number];
  zoom?: number;
}) {
  return (
    <div
      className="overflow-hidden rounded-lg border bg-card shadow-sm"
      style={{ height: typeof height === "number" ? `${height}px` : height }}
    >
      <MapView markers={markers} center={center} zoom={zoom} height="100%" fitMarkers />
    </div>
  );
}
