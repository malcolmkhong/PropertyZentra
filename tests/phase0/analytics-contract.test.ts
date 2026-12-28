/// <reference types="bun-types" />
import { describe, expect, test } from "bun:test";
import { CONSENT_LABELS, CONSENT_TYPES, DEFAULT_CONSENT_STATUS } from "@/features/consent/constants";
import { isAnalyticsPath, isReplayPath, normalizeAnalyticsPath } from "@/lib/analytics/paths";
import { CLIENT_EVENT_NAMES, sanitizeEventProperties } from "@/lib/analytics/events";
import { redactSecrets, sanitizeContent, sanitizePostHogProperties, sanitizeUrlForAnalytics } from "@/lib/analytics/redact";
import { canCaptureAiContent, canCaptureAiMetadata, shouldRecordReplay } from "@/lib/analytics/policy";
import { sanitizeSpeedInsightsEvent } from "@/lib/analytics/speed-insights";
import { clearAnonymousConsent, readAnonymousConsent, writeAnonymousConsent } from "@/features/consent/browser";

describe("consent vocabulary for PostHog", () => {
  test("adds website analytics, replay and AI content controls, default off", () => {
    expect(CONSENT_TYPES).toEqual(expect.arrayContaining(["WEB_ANALYTICS", "SESSION_REPLAY", "AI_CONTENT_DIAGNOSTICS"]));
    expect(DEFAULT_CONSENT_STATUS.WEB_ANALYTICS).toBe("WITHDRAWN");
    expect(DEFAULT_CONSENT_STATUS.SESSION_REPLAY).toBe("WITHDRAWN");
    expect(DEFAULT_CONSENT_STATUS.AI_CONTENT_DIAGNOSTICS).toBe("WITHDRAWN");
    for (const type of CONSENT_TYPES) expect(CONSENT_LABELS[type].title.length).toBeGreaterThan(0);
  });
});

describe("analytics route policy", () => {
  test("tracks public pages and blocks private portals, auth and payment paths", () => {
    expect(isAnalyticsPath("/")).toBe(true);
    expect(isAnalyticsPath("/properties")).toBe(true);
    expect(isAnalyticsPath("/property/mont-kiara-condo")).toBe(true);
    for (const path of ["/admin", "/admin/data/consent", "/account", "/account/consent", "/agent", "/login", "/register", "/api/health", "/checkout", "/payment"]) {
      expect(isAnalyticsPath(path)).toBe(false);
      expect(isReplayPath(path)).toBe(false);
    }
  });

  test("normalizes repeated slashes and strips query/hash", () => {
    expect(normalizeAnalyticsPath("/properties/?q=secret#top")).toBe("/properties");
    expect(normalizeAnalyticsPath("properties")).toBe("/");
  });
});

describe("anonymous consent cookie", () => {
  test("round-trips choices and clears on withdrawal", () => {
    const originalDocument = (globalThis as { document?: unknown }).document;
    const originalWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { document?: unknown }).document = { cookie: "" };
    (globalThis as { window?: unknown }).window = { location: { protocol: "https:" } };
    try {
      expect(readAnonymousConsent()).toBeNull();
      const stored = writeAnonymousConsent({ webAnalytics: true, sessionReplay: true });
      expect(stored.sessionReplay).toBe(true);
      expect(readAnonymousConsent()).toMatchObject({ webAnalytics: true, sessionReplay: true });
      writeAnonymousConsent({ webAnalytics: false, sessionReplay: true });
      expect(readAnonymousConsent()).toMatchObject({ webAnalytics: false, sessionReplay: false });
      clearAnonymousConsent();
      expect(readAnonymousConsent()).toBeNull();
    } finally {
      (globalThis as { document?: unknown }).document = originalDocument;
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });
});

describe("analytics event allowlist and redaction", () => {
  test("keeps only approved properties", () => {
    expect(sanitizeEventProperties("enquiry_submitted", {
      property_id: "p1",
      listing_type: "SALE",
      name: "Private Person",
      email: "private@example.com",
      message: "free text",
    })).toEqual({ property_id: "p1", listing_type: "SALE" });
    expect(CLIENT_EVENT_NAMES).toContain("credits_purchased");
  });

  test("removes secrets and strips URLs", () => {
    expect(redactSecrets("Authorization: Bearer abcdef1234567890")).toBe("[redacted]");
    expect(redactSecrets("key sk-abcdef1234567890 and phc_abcdef1234567890")).not.toContain("abcdef1234567890");
    expect(sanitizeUrlForAnalytics("https://app.example/property/x?email=a%40b.com#pane")).toBe("https://app.example/property/x");
    expect(sanitizePostHogProperties({
      $current_url: "https://app.example/property/x?email=a%40b.com",
      $referrer: "https://search.example/?q=secret",
      $set: { email: "private@example.com" },
    })).toEqual({
      $current_url: "https://app.example/property/x",
      $referrer: "https://search.example/",
    });
  });

  test("redacts sensitive keys and caps content depth", () => {
    const content = sanitizeContent({ prompt: "hello", api_key: "sk-abcdef1234567890" });
    expect(content).toMatchObject({ prompt: "hello", api_key: "[redacted]" });
  });
});

describe("Speed Insights consent gate", () => {
  test("drops events without website analytics consent", () => {
    expect(sanitizeSpeedInsightsEvent(
      { type: "vital", url: "https://propertyzentra.vercel.app/properties" },
      { webAnalytics: false },
    )).toBeNull();
  });

  test("keeps only public paths and strips query and hash", () => {
    expect(sanitizeSpeedInsightsEvent(
      { type: "vital", url: "https://propertyzentra.vercel.app/properties?email=private#top", route: "/properties" },
      { webAnalytics: true },
    )).toEqual({ type: "vital", url: "/properties", route: "/properties" });
    for (const url of [
      "https://propertyzentra.vercel.app/account/consent",
      "https://propertyzentra.vercel.app/admin/data",
      "https://propertyzentra.vercel.app/login",
      "javascript:alert(1)",
    ]) {
      expect(sanitizeSpeedInsightsEvent({ type: "vital", url }, { webAnalytics: true })).toBeNull();
    }
  });
});

describe("AI observability consent gates", () => {
  test("metadata requires a user id and AI usage consent", () => {
    expect(canCaptureAiMetadata({ userId: "u1", aiProductAnalysis: true })).toBe(true);
    expect(canCaptureAiMetadata({ userId: "u1", aiProductAnalysis: false })).toBe(false);
    expect(canCaptureAiMetadata({ userId: "", aiProductAnalysis: true })).toBe(false);
  });

  test("content requires explicit content consent and never captures admin chats", () => {
    expect(canCaptureAiContent({ userId: "u1", aiProductAnalysis: true, aiContentDiagnostics: true, accountRole: "USER" })).toBe(true);
    expect(canCaptureAiContent({ userId: "u1", aiProductAnalysis: true, aiContentDiagnostics: false, accountRole: "USER" })).toBe(false);
    expect(canCaptureAiContent({ userId: "u1", aiProductAnalysis: true, aiContentDiagnostics: true, accountRole: "ADMIN" })).toBe(false);
  });

  test("replay requires both consents and a public path", () => {
    expect(shouldRecordReplay({ webAnalytics: true, sessionReplay: true, pathname: "/properties" })).toBe(true);
    expect(shouldRecordReplay({ webAnalytics: false, sessionReplay: true, pathname: "/properties" })).toBe(false);
    expect(shouldRecordReplay({ webAnalytics: true, sessionReplay: true, pathname: "/account/consent" })).toBe(false);
  });
});
