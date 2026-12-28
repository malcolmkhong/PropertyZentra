"use client";

/**
 * [INPUT]: depends on lazy dynamic import of posthog-js, first-party consent decisions, route policy, event allowlist and redaction helpers
 * [OUTPUT]: exports applyAnalyticsConsent, hasWebAnalyticsConsent, capturePageview, syncReplayForPath and captureClientEvent
 * [POS]: browser analytics gateway; the only module that initializes PostHog, opts in, identifies, resets and captures browser events; also exposes the live WEB_ANALYTICS flag for other consent-gated browser measurement
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { CaptureResult } from "posthog-js";
import { isAnalyticsPath, normalizeAnalyticsPath } from "./paths";
import { shouldRecordReplay } from "./policy";
import { sanitizePostHogProperties, sanitizeUrlForAnalytics } from "./redact";
import { CLIENT_EVENT_NAMES, sanitizeEventProperties, type ClientEventName } from "./events";

type PostHogClient = (typeof import("posthog-js"))["default"];

export type ClientConsentInput = {
  source: "anonymous" | "account";
  userId?: string | null;
  webAnalytics: boolean;
  sessionReplay: boolean;
  aiContentDiagnostics: boolean;
};

type ConsentSnapshot = {
  source: "anonymous" | "account";
  userId: string | null;
  webAnalytics: boolean;
  sessionReplay: boolean;
  aiContentDiagnostics: boolean;
};

let snapshot: ConsentSnapshot = {
  source: "anonymous",
  userId: null,
  webAnalytics: false,
  sessionReplay: false,
  aiContentDiagnostics: false,
};
let sdk: PostHogClient | null = null;
let initPromise: Promise<PostHogClient | null> | null = null;
let identifiedId: string | null = null;
let currentPath = "/";
let lastPageviewPath: string | null = null;

function projectToken(): string {
  return (process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN ?? "").trim();
}

function projectHost(): string {
  return (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "").trim() || "https://us.i.posthog.com";
}

function sanitizeBeforeSend(event: CaptureResult): CaptureResult | null {
  const rawPath = currentPath || (typeof event.properties?.$pathname === "string" ? event.properties.$pathname : "/");
  const path = normalizeAnalyticsPath(rawPath);
  if (!isAnalyticsPath(path) && !(CLIENT_EVENT_NAMES as readonly string[]).includes(event.event)) return null;
  if (event.event === "$pageview" && !isAnalyticsPath(path)) return null;
  if (event.event === "$snapshot" && !shouldRecordReplay({ ...snapshot, pathname: path })) return null;
  const { $set: _set, $set_once: _setOnce, ...rest } = event;
  const properties = sanitizePostHogProperties((event.properties ?? {}) as Record<string, unknown>);
  return { ...rest, properties };
}

async function initSdk(): Promise<PostHogClient | null> {
  if (sdk) return sdk;
  if (initPromise) return initPromise;
  const token = projectToken();
  if (!token) return null;
  initPromise = (async () => {
    try {
      const mod = await import("posthog-js");
      const posthog = mod.default;
      const host = projectHost();
      posthog.init(token, {
        api_host: host,
        ui_host: host.includes("eu.") ? "https://eu.posthog.com" : "https://us.posthog.com",
        defaults: "2026-08-30",
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        capture_exceptions: false,
        capture_heatmaps: false,
        rageclick: false,
        disable_session_recording: true,
        enable_recording_console_log: false,
        mask_all_text: true,
        mask_all_element_attributes: true,
        session_recording: {
          maskAllInputs: true,
          blockSelector: ".ph-no-capture, [data-ph-no-capture], form",
          recordHeaders: false,
          recordBody: false,
        },
        opt_out_capturing_by_default: true,
        opt_out_persistence_by_default: true,
        persistence: "localStorage",
        person_profiles: "identified_only",
        advanced_disable_flags: true,
        capture_performance: { web_vitals: true, network_timing: false },
        before_send: sanitizeBeforeSend,
      } as Parameters<PostHogClient["init"]>[1]);
      sdk = posthog;
      return posthog;
    } catch {
      return null;
    }
  })();
  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

function normalized(input: ClientConsentInput): ConsentSnapshot {
  const webAnalytics = input.webAnalytics === true;
  return {
    source: input.source,
    userId: input.source === "account" ? input.userId ?? null : null,
    webAnalytics,
    sessionReplay: webAnalytics && input.sessionReplay === true,
    aiContentDiagnostics: input.source === "account" && input.aiContentDiagnostics === true,
  };
}

/** True only while the browser has active WEB_ANALYTICS consent. */
export function hasWebAnalyticsConsent(): boolean {
  return snapshot.webAnalytics;
}

/** Apply the current consent state. Turns PostHog off and resets identity when consent is absent. */
export async function applyAnalyticsConsent(input: ClientConsentInput): Promise<void> {
  snapshot = normalized(input);
  try {
    if (!snapshot.webAnalytics) {
      if (sdk) {
        sdk.stopSessionRecording();
        sdk.opt_out_capturing();
        sdk.reset();
      }
      identifiedId = null;
      lastPageviewPath = null;
      return;
    }
    const ph = await initSdk();
    if (!ph) return;
    const targetId = snapshot.userId;
    if (identifiedId !== targetId) {
      ph.stopSessionRecording();
      ph.reset();
      identifiedId = targetId;
    }
    ph.opt_in_capturing({ captureEventName: false });
    if (targetId) ph.identify(targetId);
    if (shouldRecordReplay({ ...snapshot, pathname: currentPath })) {
      ph.startSessionRecording({ sampling: true, linked_flag: false });
    } else {
      ph.stopSessionRecording();
    }
  } catch {
    // Analytics must never break the page.
  }
}

/** Capture one sanitized pageview for an allowed public path. */
export function capturePageview(pathname: string): void {
  const path = normalizeAnalyticsPath(pathname);
  currentPath = path;
  if (!snapshot.webAnalytics || !sdk) return;
  if (!isAnalyticsPath(path)) {
    lastPageviewPath = null;
    return;
  }
  if (lastPageviewPath === path) return;
  lastPageviewPath = path;
  try {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const referrer = typeof document !== "undefined" ? sanitizeUrlForAnalytics(document.referrer) : undefined;
    sdk.capture("$pageview", {
      $current_url: `${origin}${path}`,
      $pathname: path,
      ...(referrer ? { $referrer: referrer } : {}),
    });
  } catch {
    // Capture is best effort.
  }
}

/** Start or stop replay when the route or consent changes. */
export function syncReplayForPath(pathname: string): void {
  const path = normalizeAnalyticsPath(pathname);
  currentPath = path;
  if (!sdk) return;
  try {
    if (shouldRecordReplay({ ...snapshot, pathname: path })) {
      sdk.startSessionRecording({ sampling: true, linked_flag: false });
    } else {
      sdk.stopSessionRecording();
    }
  } catch {
    // Replay must never break navigation.
  }
}

/** Capture one allowlisted custom event after a successful user action. */
export async function captureClientEvent(
  name: ClientEventName,
  properties?: Record<string, unknown>,
): Promise<void> {
  if (!snapshot.webAnalytics || !(CLIENT_EVENT_NAMES as readonly string[]).includes(name)) return;
  try {
    if (!sdk) await applyAnalyticsConsent(snapshot);
    if (!sdk) return;
    sdk.capture(name, sanitizeEventProperties(name, properties) as Parameters<PostHogClient["capture"]>[1]);
  } catch {
    // Capture is best effort.
  }
}
