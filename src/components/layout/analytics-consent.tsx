"use client";

/**
 * [INPUT]: depends on useSession, usePathname, /api/account/consent, first-party anonymous consent cookie and the browser analytics gateway
 * [OUTPUT]: exports AnalyticsConsent, the anonymous consent banner and lifecycle bridge that syncs account consent, pageviews, replay and logout resets
 * [POS]: root layout client island; the only place the browser learns a visitor's consent choice and applies it to PostHog
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth/client/use-session";
import { apiJson } from "@/lib/core/api-client";
import { CONSENT_POLICY_VERSION } from "@/features/consent/constants";
import { readAnonymousConsent, writeAnonymousConsent } from "@/features/consent/browser";
import { applyAnalyticsConsent, capturePageview, syncReplayForPath, type ClientConsentInput } from "@/lib/analytics/client";

type ConsentRow = { consentType: string; status: string };

export function AnalyticsConsent() {
  const session = useSession();
  const pathname = usePathname() || "/";
  const [bannerOpen, setBannerOpen] = useState(false);
  const [webAnalytics, setWebAnalytics] = useState(false);
  const [sessionReplay, setSessionReplay] = useState(false);
  const [saving, setSaving] = useState(false);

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
      const webAnalytics = active("WEB_ANALYTICS");
      const sessionReplay = active("SESSION_REPLAY");
      // Mirror the account choice to the first-party cookie so logout cannot revive an older device choice.
      writeAnonymousConsent({ webAnalytics, sessionReplay });
      await activate({
        source: "account",
        userId,
        webAnalytics,
        sessionReplay,
        aiContentDiagnostics: active("AI_CONTENT_DIAGNOSTICS"),
      });
    } catch {
      await activate({ source: "account", userId, webAnalytics: false, sessionReplay: false, aiContentDiagnostics: false });
    }
  }, [activate]);

  const loadAnonymousConsent = useCallback(async (openWhenUndecided: boolean) => {
    const stored = readAnonymousConsent();
    const current = stored && stored.policyVersion === CONSENT_POLICY_VERSION;
    if (current) {
      setWebAnalytics(stored.webAnalytics);
      setSessionReplay(stored.sessionReplay);
    } else {
      setWebAnalytics(false);
      setSessionReplay(false);
    }
    await activate({
      source: "anonymous",
      userId: null,
      webAnalytics: current ? stored.webAnalytics : false,
      sessionReplay: current ? stored.sessionReplay : false,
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

  if (!bannerOpen) return null;

  return (
    <section
      data-ph-no-capture
      aria-label="Analytics choices"
      className="fixed inset-x-3 bottom-3 z-[80] mx-auto max-w-xl rounded-xl border bg-background p-4 text-foreground shadow-xl sm:inset-x-auto sm:left-4"
    >
      <p className="text-sm font-semibold">Help us improve PropertyZentra</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        We use PostHog to understand page visits and key actions. Nothing is sent until you choose. Session replay is optional, covers public pages only, and masks all text and inputs.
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
  );
}
