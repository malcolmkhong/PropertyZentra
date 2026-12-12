"use client";

import dynamic from "next/dynamic";
import type { MapMarker } from "@/components/map/map-view";

const MapView = dynamic(() => import("@/components/map/map-view"), {
  ssr: false,
  loading: () => <div className="h-[420px] w-full animate-pulse rounded-lg bg-muted" />,
});

/** Client island wrapper — the TomTom map cannot render on the server. */
export function PropertyMap({ markers, traffic = false }: { markers: MapMarker[]; traffic?: boolean }) {
  return <MapView markers={markers} height={420} zoom={14} traffic={traffic} />;
}
