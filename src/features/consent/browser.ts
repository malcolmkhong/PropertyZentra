/**
 * [INPUT]: depends on client-safe consent vocabulary in ./constants
 * [OUTPUT]: exports ANALYTICS_CONSENT_COOKIE, AnonymousConsent, readAnonymousConsent, writeAnonymousConsent and clearAnonymousConsent
 * [POS]: first-party cookie store for visitors without an account; the client analytics gateway reads it before starting PostHog or showing the consent banner
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { CONSENT_POLICY_VERSION } from "./constants";

export const ANALYTICS_CONSENT_COOKIE = "pz_analytics_consent";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

export type AnonymousConsent = {
  webAnalytics: boolean;
  sessionReplay: boolean;
  policyVersion: string;
  decidedAt: string;
};

export const DENIED_ANONYMOUS_CONSENT: AnonymousConsent = {
  webAnalytics: false,
  sessionReplay: false,
  policyVersion: CONSENT_POLICY_VERSION,
  decidedAt: "",
};

export function readAnonymousConsent(): AnonymousConsent | null {
  if (typeof document === "undefined") return null;
  const prefix = `${ANALYTICS_CONSENT_COOKIE}=`;
  const part = document.cookie.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix));
  if (!part) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(part.slice(prefix.length))) as Partial<AnonymousConsent>;
    if (typeof parsed.webAnalytics !== "boolean" || typeof parsed.sessionReplay !== "boolean") return null;
    return {
      webAnalytics: parsed.webAnalytics,
      sessionReplay: parsed.webAnalytics && parsed.sessionReplay,
      policyVersion: typeof parsed.policyVersion === "string" ? parsed.policyVersion : "",
      decidedAt: typeof parsed.decidedAt === "string" ? parsed.decidedAt : "",
    };
  } catch {
    return null;
  }
}

export function writeAnonymousConsent(input: { webAnalytics: boolean; sessionReplay: boolean }): AnonymousConsent {
  const value: AnonymousConsent = {
    webAnalytics: input.webAnalytics === true,
    sessionReplay: input.webAnalytics === true && input.sessionReplay === true,
    policyVersion: CONSENT_POLICY_VERSION,
    decidedAt: new Date().toISOString(),
  };
  if (typeof document !== "undefined") {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${ANALYTICS_CONSENT_COOKIE}=${encodeURIComponent(JSON.stringify(value))}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  }
  return value;
}

export function clearAnonymousConsent(): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ANALYTICS_CONSENT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}
