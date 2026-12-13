"use client";

import dynamic from "next/dynamic";
import type { MapMarker } from "@/components/map/map-view";

const MapView = dynamic(() => import("@/components/map/map-view"), {
  ssr: false,
  loading: () => <div className="h-[420px] animate-pulse rounded-lg bg-muted" />,
});

/**
 * Client wrapper so the map can be embedded in server components.
 * Single marker: PropertyZentra HQ at KLCC.
 */
export function ContactMap() {
  const markers: MapMarker[] = [
    { lat: 3.1578, lng: 101.7118, label: "PropertyZentra HQ", kind: "area" },
  ];

  return (
    <MapView
      markers={markers}
      center={[101.7118, 3.1578]}
      zoom={14}
      height={420}
      className="overflow-hidden rounded-lg border"
    />
  );
}
