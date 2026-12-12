/** Direct tests for the small map components not covered by the browser suite. */
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MARKER_KIND_STYLE } from "@/components/map/marker-kinds";
import { amenityMarkers } from "@/components/map/amenity-markers";
import { MapLegend } from "@/components/map/map-legend";
import { MapStyleProvider, useMapStyle } from "@/components/map/map-style-context";
import { MapCard } from "@/components/map/map-card";
import MapView from "@/components/map/map-view";
import { resolveMapStyle } from "@/lib/map/map-providers";

describe("core map components", () => {
  test("marker kinds all have a visible colour and glyph", () => {
    const entries = Object.values(MARKER_KIND_STYLE);
    expect(entries.length).toBeGreaterThan(5);
    for (const style of entries) {
      expect(style.color).toMatch(/^#/);
      expect(typeof style.glyph).toBe("string");
    }
  });

  test("amenity markers place nearby points with valid coordinates and labels", () => {
    const markers = amenityMarkers(
      { lat: 3.139, lng: 101.6869 },
      [
        {
          kind: "transit",
          label: "Transit",
          items: [{ name: "KLCC Station", distanceKm: 0.2, type: "LRT" }],
        },
      ] as never,
    );
    expect(markers.length).toBe(1);
    expect(markers[0].label).toContain("KLCC Station");
    expect(markers[0].lat).toBeGreaterThan(2);
    expect(markers[0].lng).toBeGreaterThan(100);
  });

  test("map legend renders each supplied kind", () => {
    const html = renderToStaticMarkup(
      <MapLegend items={[{ kind: "property", label: "Property" }, { kind: "transit", label: "Transit" }]} />,
    );
    expect(html).toContain("Property");
    expect(html).toContain("Transit");
  });

  test("map style provider exposes the resolved TomTom style", () => {
    const style = resolveMapStyle("tomtom-street-light", "server-key");
    function Probe() {
      return <span>{useMapStyle().styleId}</span>;
    }
    const html = renderToStaticMarkup(
      <MapStyleProvider value={style}>
        <Probe />
      </MapStyleProvider>,
    );
    expect(html).toContain(style.styleId);
  });

  test("MapCard and MapView are importable components", () => {
    expect(typeof MapCard).toBe("function");
    expect(typeof MapView).toBe("function");
  });
});
