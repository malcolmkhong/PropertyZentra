/**
 * The assistant must be able to answer live-traffic questions from TomTom data:
 * a catalog tool, an executor, a role-visible default and an honest summary.
 */
import { describe, expect, test } from "bun:test";
import { TOOLS, toolByName, toolsForRole } from "@/lib/ai/tools/catalog";
import { distanceSummary, locationIntelligenceSummary, locationIntelligenceTable, straightLineKm } from "@/lib/ai/tools/executors/map-reads";
import type { PropertyIntelligence } from "@/lib/map/property-intelligence";

describe("area_traffic_get tool", () => {
  test("declared once, readable, reachable by every chat role", () => {
    const matches = TOOLS.filter((tool) => tool.name === "area_traffic_get");
    expect(matches.length).toBe(1);
    const tool = toolByName("area_traffic_get")!;
    expect(tool.effect).toBe("read");
    expect(tool.roles).toEqual(["ADMIN", "AGENT", "USER"]);
    for (const role of ["ADMIN", "AGENT", "USER"] as const) {
      expect(toolsForRole(role).some((item) => item.name === "area_traffic_get")).toBe(true);
    }
    expect(tool.description).toContain("NOT vehicle counts");
    expect(tool.description).toContain("named road");
    expect(tool.argsHint).toContain("place?");
  });

  test("executor is registered", async () => {
    const { executeAuthorizedTool } = await import("@/lib/ai/tools/executors");
    expect(executeAuthorizedTool).toBeTypeOf("function");
    // A missing area produces a clear error, not a silent guess.
    const authorization = { ok: true, tool: { name: "area_traffic_get" }, policy: { actorRole: "USER" } } as never;
    await expect(
      executeAuthorizedTool(authorization, { area: "__not_an_area__" }, { userId: "u", userName: "u", role: "USER" }),
    ).rejects.toThrow("not found");
  });
});

const intel: PropertyIntelligence = {
  point: { lat: 3.1, lng: 101.6 },
  traffic: {
    level: "heavy",
    averageSpeedRatio: 0.3,
    segmentsReported: 5,
    roads: [{ name: "Federal Highway", roadClass: "Motorway", currentSpeed: 24, freeFlowSpeed: 80, speedRatio: 0.3, closed: false }],
  },
  incidents: { count: 2, items: [{ type: "Traffic jam", severity: null, description: null, roadName: "Federal Highway" }] },
  access: { destinationName: "Kuala Lumpur", distanceKm: 8.2, travelTimeMinutes: 25, trafficDelayMinutes: 12 },
  essentials: {
    groceries: [{ id: null, name: "Jaya Grocer", address: null, category: "market", lat: null, lng: null, distanceKm: 1.2 }],
    healthcare: [{ id: null, name: "Clinic", address: null, category: "clinic", lat: null, lng: null, distanceKm: 0.8 }],
    education: [{ id: null, name: "School", address: null, category: "school", lat: null, lng: null, distanceKm: 0.6 }],
  },
  caveat: "Traffic data comes from TomTom probe measurements of speed and travel time. It is not a vehicle count.",
  historicalVolumeAvailable: false,
  fetchedAt: "2026-12-12T00:00:00.000Z",
  fromCache: true,
};

describe("distance_get tool", () => {
  test("declared once, readable, reachable by every chat role", () => {
    const matches = TOOLS.filter((tool) => tool.name === "distance_get");
    expect(matches.length).toBe(1);
    const tool = toolByName("distance_get")!;
    expect(tool.effect).toBe("read");
    expect(tool.roles).toEqual(["ADMIN", "AGENT", "USER"]);
    expect(tool.description).toContain("how far");
    expect(tool.argsHint).toContain("from");
  });

  test("straight-line km and summary name both endpoints", () => {
    // KL → roughly one degree north: ~111 km
    expect(straightLineKm({ lat: 3, lng: 101 }, { lat: 4, lng: 101 })).toBeGreaterThan(110);
    const text = distanceSummary(
      { label: "Mont Kiara", lat: 3.16, lng: 101.65 },
      { label: "KLCC", lat: 3.15, lng: 101.71 },
      { distanceKm: 8.2, travelTimeSeconds: 1500, trafficDelaySeconds: 300, arrivalTime: "2026-12-12T09:00:00Z" },
    );
    expect(text).toContain("Mont Kiara (3.1600, 101.6500)");
    expect(text).toContain("KLCC (3.1500, 101.7100)");
    expect(text).toContain("driving 8.20 km");
    expect(text).toContain("5 min traffic delay");
    expect(text).toContain("straight-line is calculated");
  });
});

describe("location intelligence answer", () => {
  test("summary states speeds, delay and the caveat — never a vehicle count", () => {
    const text = locationIntelligenceSummary("Mont Kiara", intel);
    expect(text).toContain("traffic is slow");
    expect(text).toContain("30% of free-flow speed");
    expect(text).toContain("Federal Highway: 24 km/h");
    expect(text).toContain("12 min delay");
    expect(text).toContain("not a vehicle count");
  });

  test("table is renderable by the generic data-table block", () => {
    const table = locationIntelligenceTable(intel);
    expect(table.columns.length).toBeGreaterThan(0);
    expect(table.rows.length).toBeGreaterThan(3);
    expect(table.rows.some((row) => row.includes("Federal Highway"))).toBe(true);
    expect(table.rows.every((row) => row.length === table.columns.length)).toBe(true);
  });
});
