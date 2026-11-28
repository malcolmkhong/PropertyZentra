"use client";

import dynamic from "next/dynamic";
import type { MapMarker } from "@/components/map/map-view";

const MapView = dynamic(() => import("@/components/map/map-view"), {
  ssr: false,
  loading: () => <div className="h-[420px] w-full animate-pulse rounded-lg bg-muted" />,
});

/** Client island wrapper — MapLibre cannot render on the server. */
export function PropertyMap({ markers }: { markers: MapMarker[] }) {
  return <MapView markers={markers} height={420} zoom={14} />;
}
