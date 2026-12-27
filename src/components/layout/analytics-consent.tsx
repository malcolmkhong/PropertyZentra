"use client";

/**
 * [INPUT]: depends on useSession, usePathname, /api/account/consent, first-party anonymous consent cookie, browser analytics gateway, Speed Insights event gate and @vercel/speed-insights/next
 * [OUTPUT]: exports AnalyticsConsent, the anonymous consent banner and lifecycle bridge that syncs account consent, pageviews, replay, logout resets and consent-gated Vercel Speed Insights
 * [POS]: root layout client island; the only place the browser learns a visitor's consent choice and applies it to PostHog and Vercel Speed Insights. Speed Insights mounts after the first WEB_ANALYTICS opt-in, then drops events on withdrawal or private routes.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState, type ComponentProps } from "react";
import { usePathname } from "next/navigation";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth/client/use-session";
import { apiJson } from "@/lib/core/api-client";
import { CONSENT_POLICY_VERSION } from "@/features/consent/constants";
import { readAnonymousConsent, writeAnonymousConsent } from "@/features/consent/browser";
import { applyAnalyticsConsent, capturePageview, hasWebAnalyticsConsent, syncReplayForPath, type ClientConsentInput } from "@/lib/analytics/client";
import { sanitizeSpeedInsightsEvent } from "@/lib/analytics/speed-insights";

type ConsentRow = { consentType: string; status: string };
type SpeedInsightsBeforeSend = NonNullable<ComponentProps<typeof SpeedInsights>["beforeSend"]>;

export function AnalyticsConsent() {
  const session = useSession();
  const pathname = usePathname() || "/";
  const [bannerOpen, setBannerOpen] = useState(false);
  const [webAnalytics, setWebAnalytics] = useState(false);
  const [sessionReplay, setSessionReplay] = useState(false);
  const [speedInsightsActivated, setSpeedInsightsActivated] = useState(false);
  const [saving, setSaving] = useState(false);
  const speedInsightsBeforeSend = useCallback<SpeedInsightsBeforeSend>(
    (event) => sanitizeSpeedInsightsEvent(event, { webAnalytics: hasWebAnalyticsConsent() }),
    [],
  );

  const activate = useCallback(async (input: ClientConsentInput) => {
    await applyAnalyticsConsent(input);
    const path = typeof window !== "undefined" ? window.location.pathname : "/";
    capturePageview(path);
    syncReplayForPath(path);
  }, []);

  const loadAccountConsent = useCallback(async (userId: string) => {
    try {
      const data = await apiJson<{ consents: ConsentRow[] }>("/api/account/consent");
      const active = (type: string) => data.consents?.some((row) => row.consentType === type && row.status === "ACTIVE") === true;
      const webAnalyticsAllowed = active("WEB_ANALYTICS");
      const sessionReplayAllowed = active("SESSION_REPLAY");
      // Mirror the account choice to the first-party cookie so logout cannot revive an older device choice.
      writeAnonymousConsent({ webAnalytics: webAnalyticsAllowed, sessionReplay: sessionReplayAllowed });
      if (webAnalyticsAllowed) setSpeedInsightsActivated(true);
      await activate({
        source: "account",
        userId,
        webAnalytics: webAnalyticsAllowed,
        sessionReplay: sessionReplayAllowed,
        aiContentDiagnostics: active("AI_CONTENT_DIAGNOSTICS"),
      });
    } catch {
      await activate({ source: "account", userId, webAnalytics: false, sessionReplay: false, aiContentDiagnostics: false });
    }
  }, [activate]);

  const loadAnonymousConsent = useCallback(async (openWhenUndecided: boolean) => {
    const stored = readAnonymousConsent();
    const current = stored && stored.policyVersion === CONSENT_POLICY_VERSION;
    const webAnalyticsAllowed = current ? stored.webAnalytics : false;
    const sessionReplayAllowed = current ? stored.sessionReplay : false;
    setWebAnalytics(webAnalyticsAllowed);
    setSessionReplay(sessionReplayAllowed);
    if (webAnalyticsAllowed) setSpeedInsightsActivated(true);
    await activate({
      source: "anonymous",
      userId: null,
      webAnalytics: webAnalyticsAllowed,
      sessionReplay: sessionReplayAllowed,
      aiContentDiagnostics: false,
    });
    if (openWhenUndecided) setBannerOpen(!current);
  }, [activate]);

  useEffect(() => {
    if (session.status === "authenticated" && session.data?.user.id) {
      setBannerOpen(false);
      void loadAccountConsent(session.data.user.id);
    } else if (session.status === "unauthenticated") {
      void loadAnonymousConsent(true);
    }
  }, [session.status, session.data?.user.id, loadAccountConsent, loadAnonymousConsent]);

  useEffect(() => {
    capturePageview(pathname);
    syncReplayForPath(pathname);
  }, [pathname]);

  useEffect(() => {
    const refresh = () => {
      if (session.status === "authenticated" && session.data?.user.id) void loadAccountConsent(session.data.user.id);
      else if (session.status === "unauthenticated") void loadAnonymousConsent(false);
    };
    const open = () => {
      if (session.status === "unauthenticated") {
        const stored = readAnonymousConsent();
        const current = stored && stored.policyVersion === CONSENT_POLICY_VERSION;
        setWebAnalytics(current ? stored.webAnalytics : false);
        setSessionReplay(current ? stored.sessionReplay : false);
        setBannerOpen(true);
      }
    };
    window.addEventListener("pz:consent-changed", refresh);
    window.addEventListener("pz:open-consent", open);
    return () => {
      window.removeEventListener("pz:consent-changed", refresh);
      window.removeEventListener("pz:open-consent", open);
    };
  }, [session.status, session.data?.user.id, loadAccountConsent, loadAnonymousConsent]);

  async function saveChoice(allowAnalytics: boolean, allowReplay: boolean) {
    setSaving(true);
    try {
      const value = writeAnonymousConsent({ webAnalytics: allowAnalytics, sessionReplay: allowAnalytics && allowReplay });
      setWebAnalytics(value.webAnalytics);
      setSessionReplay(value.sessionReplay);
      if (value.webAnalytics) setSpeedInsightsActivated(true);
      await activate({
        source: "anonymous",
        userId: null,
        webAnalytics: value.webAnalytics,
        sessionReplay: value.sessionReplay,
        aiContentDiagnostics: false,
      });
      setBannerOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {speedInsightsActivated ? <SpeedInsights beforeSend={speedInsightsBeforeSend} /> : null}
      {bannerOpen ? (
        <section
          data-ph-no-capture
          aria-label="Analytics choices"
          className="fixed inset-x-3 bottom-3 z-[80] mx-auto max-w-xl rounded-xl border bg-background p-4 text-foreground shadow-xl sm:inset-x-auto sm:left-4"
        >
          <p className="text-sm font-semibold">Help us improve PropertyZentra</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            We use PostHog to understand page visits and key actions, and Vercel Speed Insights to understand page speed and loading experience on public pages. Nothing is sent until you choose. Session replay is optional, covers public pages only, and masks all text and inputs.
          </p>
          <div className="mt-3 grid gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={webAnalytics}
                onChange={(event) => {
                  setWebAnalytics(event.target.checked);
                  if (!event.target.checked) setSessionReplay(false);
                }}
                className="h-4 w-4 accent-bronze"
              />
              Website analytics
            </label>
            <label className="flex items-center gap-2 text-muted-foreground">
              <input
                type="checkbox"
                checked={sessionReplay}
                disabled={!webAnalytics}
                onChange={(event) => setSessionReplay(event.target.checked)}
                className="h-4 w-4 accent-bronze"
              />
              Session replay (public pages, masked)
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={saving} onClick={() => void saveChoice(webAnalytics, sessionReplay)}>
              {saving ? "Saving…" : "Save choices"}
            </Button>
            <Button size="sm" variant="outline" disabled={saving} onClick={() => void saveChoice(false, false)}>
              Essential only
            </Button>
            <span className="text-xs text-muted-foreground">Change this later from Privacy choices in the footer.</span>
          </div>
        </section>
      ) : null}
    </>
  );
}
