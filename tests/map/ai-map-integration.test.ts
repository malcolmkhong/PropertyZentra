/**
 * AI map integration beyond the existing tool summary tests: registration,
 * map-markers GENUI contract, noun routing and invalid input handling.
 */
import { describe, expect, test } from "bun:test";
import { TOOLS, toolByName, toolsForRole } from "@/lib/ai/tools/catalog";
import { executeAuthorizedTool } from "@/lib/ai/tools/executors";
import { withoutMissingBlockRefs } from "@/lib/ai/chat-blocks";
import { COMPONENT_SPECS, componentSpec } from "@/lib/genui/registry";
import { hasBlockView } from "@/components/genui/views";
import { mapMarkersSpec } from "@/components/genui/blocks/map-markers/spec";

describe("distance_get AI tool", () => {
  test("declared once as a read tool for every chat role", () => {
    expect(TOOLS.filter((tool) => tool.name === "distance_get").length).toBe(1);
    const tool = toolByName("distance_get")!;
    expect(tool.effect).toBe("read");
    expect(tool.roles).toEqual(["ADMIN", "AGENT", "USER"]);
    for (const role of ["ADMIN", "AGENT", "USER"] as const) {
      expect(toolsForRole(role).some((item) => item.name === "distance_get")).toBe(true);
    }
  });

  test("executor is registered and rejects missing endpoints cleanly", async () => {
    const authorization = { ok: true, tool: { name: "distance_get" }, policy: { actorRole: "USER" } } as never;
    await expect(
      executeAuthorizedTool(authorization, {}, { role: "USER" } as never),
    ).rejects.toThrow("from and to are required");
  });
});

describe("AI map-markers contract", () => {
  test("registry and lazy view loader both contain map-markers", () => {
    expect(COMPONENT_SPECS.some((spec) => spec.id === "map-markers")).toBe(true);
    expect(componentSpec("map-markers")?.id).toBe("map-markers");
    expect(hasBlockView("map-markers")).toBe(true);
  });

  test("valid marker props pass and invalid coordinates are rejected", () => {
    const valid = {
      markers: [
        { lat: 3.139, lng: 101.6869, label: "KLCC", detail: "5 listings", href: "/areas/klcc", kind: "area" },
        { lat: 3.14, lng: 101.69, label: "Listing", detail: "RM 1.2m", href: "/property/x", kind: "property" },
      ],
      title: "Search results",
    };
    expect(mapMarkersSpec.props.safeParse(valid).success).toBe(true);
    expect(mapMarkersSpec.props.safeParse({ markers: [{ ...valid.markers[0], lat: 999 }] }).success).toBe(false);
    expect(mapMarkersSpec.props.safeParse({ markers: [{ ...valid.markers[0], lng: "101" }] }).success).toBe(false);
  });

  test("chat text pointing at 'the map above' resolves to map-markers", () => {
    const kept = withoutMissingBlockRefs("The map above shows the results.", [{ component: "map-markers" }] as never);
    const removed = withoutMissingBlockRefs("The map above shows the results.", [] as never);
    expect(kept).toContain("map above");
    expect(removed).not.toContain("map above");
  });
});
