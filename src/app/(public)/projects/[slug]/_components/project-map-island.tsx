"use client";

import dynamic from "next/dynamic";
import type { MapMarker } from "@/components/map/map-view";
import { Skeleton } from "@/components/ui/skeleton";

const MapView = dynamic(() => import("@/components/map/map-view"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none border-0" />,
});

/**
 * Client island for the project location map: project marker plus a subset of
 * nearby area amenities (transit, shopping, healthcare).
 */
export function ProjectMapIsland({
  markers,
  center,
  zoom = 15,
  height = 380,
}: {
  markers: MapMarker[];
  center: [number, number];
  zoom?: number;
  height?: number;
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
