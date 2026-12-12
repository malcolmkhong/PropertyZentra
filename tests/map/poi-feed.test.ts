/** Property-area POI category contract. */
import { describe, expect, test } from "bun:test";
import { DEFAULT_MAP_PROVIDER } from "@/lib/map/map-providers";
import { POI_GROUPS, PROPERTY_POI_RADIUS_KM } from "@/lib/map/tomtom/poi-feed";

describe("property POI feed", () => {
  test("satellite is the default map style", () => {
    expect(DEFAULT_MAP_PROVIDER).toBe("tomtom-street-satellite");
  });

  test("contains exactly the nine requested groups", () => {
    expect(POI_GROUPS.map((group) => group.id)).toEqual([
      "transit",
      "groceries",
      "shopping",
      "schools",
      "healthcare",
      "parks",
      "fnb",
      "bank",
      "gas",
    ]);
    expect(POI_GROUPS.map((group) => group.label)).toEqual([
      "Transit",
      "Groceries",
      "Shopping Mall",
      "Schools",
      "Healthcare",
      "Parks",
      "F&B",
      "Bank / ATM",
      "Gas Stations",
    ]);
  });

  test("uses real TomTom category IDs and the property radius", () => {
    expect(PROPERTY_POI_RADIUS_KM).toBe(5);
    const byId = new Map(POI_GROUPS.map((group) => [group.id, group]));
    expect(byId.get("shopping")?.categorySet).toBe("7373");
    expect(byId.get("groceries")?.categorySet).toContain("7332005");
    expect(byId.get("bank")?.categorySet).toBe("7328,7397");
    expect(byId.get("gas")?.categorySet).toBe("7311");
    expect(byId.get("healthcare")?.categorySet).toContain("7326");
  });
});
