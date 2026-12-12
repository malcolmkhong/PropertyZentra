/**
 * The map layer: which TomTom style a setting resolves to, and how a live
 * speed ratio becomes a traffic reading.
 */
import { describe, expect, test } from "bun:test";
import {
  DEFAULT_MAP_PROVIDER,
  MAP_PROVIDERS,
  MAP_PROVIDER_IDS,
  MAP_SETTING_KEYS,
  getMapProvider,
  resolveMapStyle,
} from "@/lib/map/map-providers";
import { trafficLevelFromRatio } from "@/lib/map/traffic-level";

describe("map provider registry", () => {
  test("every provider is a TomTom style with a licence note and a key", () => {
    for (const provider of MAP_PROVIDERS) {
      expect(provider.vendor).toBe("TomTom");
      expect(provider.styleId).toBeTruthy();
      expect(provider.requiresKey).toBe(true);
      expect(provider.licenseNote).toContain("TomTom");
      expect(provider.keySignupUrl).toContain("tomtom.com");
    }
    expect(MAP_PROVIDER_IDS.length).toBe(MAP_PROVIDERS.length);
  });

  test("the default provider is a TomTom style", () => {
    expect(getMapProvider(DEFAULT_MAP_PROVIDER)).not.toBeNull();
    expect(getMapProvider(DEFAULT_MAP_PROVIDER)!.vendor).toBe("TomTom");
  });

  test("the Maps settings group holds only the provider and its key", () => {
    expect(MAP_SETTING_KEYS).toEqual(["mapProvider", "mapProviderApiKey"]);
  });
});

describe("resolveMapStyle", () => {
  test("a known provider resolves to its TomTom style", () => {
    const resolved = resolveMapStyle("tomtom-street-dark", "key-123");
    expect(resolved.providerId).toBe("tomtom-street-dark");
    expect(resolved.styleId).toBe("streetDark");
    expect(resolved.fallbackUsed).toBe(false);
    expect(resolved.hasApiKey).toBe(true);
  });

  test("a legacy provider id falls back to the default style with a warning", () => {
    const resolved = resolveMapStyle("openfreemap-positron", "key-123");
    expect(resolved.providerId).toBe(DEFAULT_MAP_PROVIDER);
    expect(resolved.fallbackUsed).toBe(true);
    expect(resolved.warning).toContain("openfreemap-positron");
  });

  test("the key is never part of the result — only whether one exists", () => {
    const withKey = resolveMapStyle(DEFAULT_MAP_PROVIDER, "secret-key");
    const withoutKey = resolveMapStyle(DEFAULT_MAP_PROVIDER, "");
    expect(JSON.stringify(withKey)).not.toContain("secret-key");
    expect(withKey.hasApiKey).toBe(true);
    expect(withoutKey.hasApiKey).toBe(false);
  });
});

describe("traffic level", () => {
  test("a free-flowing road reads as free flow, a jam reads as heavy", () => {
    expect(trafficLevelFromRatio(1)).toBe("free-flow");
    expect(trafficLevelFromRatio(0.8)).toBe("free-flow");
    expect(trafficLevelFromRatio(0.6)).toBe("moderate");
    expect(trafficLevelFromRatio(0.2)).toBe("heavy");
  });

  test("no ratio reads as unknown rather than guessing", () => {
    expect(trafficLevelFromRatio(null)).toBe("unknown");
    expect(trafficLevelFromRatio(Number.NaN)).toBe("unknown");
  });
});
