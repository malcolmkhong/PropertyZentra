/**
 * [INPUT]: depends on /api/account/consent, shared consent labels/policy version and shared UI switch/button primitives
 * [OUTPUT]: exports ConsentManager with AI, website analytics, replay and AI content diagnostics consent rows
 * [POS]: client island of the account consent screen; renders consent labels, applies dependency rules and notifies the client analytics bridge
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

/** Account consent controls for AI, website analytics, replay and cross-border processing. */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { CONSENT_LABELS, CONSENT_POLICY_VERSION } from "@/features/consent/constants";

type Consent = { consentType: string; status: string; policyVersion: string | null; grantedAt: string | null; withdrawnAt: string | null };

async function putConsent(consentType: string, active: boolean) {
  const result = await apiJson<{ ok: boolean; error?: string }>("/api/account/consent", {
    method: "PUT",
    body: JSON.stringify({ consentType, active, policyVersion: CONSENT_POLICY_VERSION }),
  });
  if (!result.ok) throw new Error(result.error ?? "Could not update consent");
}

export function ConsentManager() {
  const [consents, setConsents] = useState<Consent[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ consents: Consent[] }>("/api/account/consent");
      setConsents(data.consents ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load consent settings"));
    }
  }, []);

  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  async function update(consentType: string, active: boolean) {
    try {
      await putConsent(consentType, active);
      if (consentType === "WEB_ANALYTICS" && !active) await putConsent("SESSION_REPLAY", false);
      if (consentType === "SESSION_REPLAY" && active) await putConsent("WEB_ANALYTICS", true);
      if (consentType === "AI_PRODUCT_ANALYSIS" && !active) await putConsent("AI_CONTENT_DIAGNOSTICS", false);
      if (consentType === "AI_CONTENT_DIAGNOSTICS" && active) await putConsent("AI_PRODUCT_ANALYSIS", true);
      toast.success(active ? "Consent enabled" : "Consent withdrawn");
      await load();
      window.dispatchEvent(new Event("pz:consent-changed"));
    } catch (e) {
      toast.error(errorMessage(e, "Could not update consent"));
    }
  }

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-xl font-semibold">Privacy consent</h1>
        <p className="text-sm text-muted-foreground">Choose how PropertyZentra may use your details for AI help and website analytics. Each optional control is off until you turn it on.</p>
      </div>
      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {consents.map((consent) => (
        <div key={consent.consentType} className="flex items-start justify-between gap-4 rounded-lg border p-4">
          <div className="grid gap-1">
            <p className="text-sm font-medium">{CONSENT_LABELS[consent.consentType as keyof typeof CONSENT_LABELS]?.title ?? consent.consentType.replaceAll("_", " ")}</p>
            <p className="text-xs text-muted-foreground">{CONSENT_LABELS[consent.consentType as keyof typeof CONSENT_LABELS]?.description}</p>
            <Badge variant={consent.status === "ACTIVE" ? "default" : "secondary"}>{consent.status === "ACTIVE" ? "Active" : consent.status === "WITHDRAWN" ? "Withdrawn" : consent.status}</Badge>
            <p className="text-xs text-muted-foreground">Policy {consent.policyVersion ?? "not set"}</p>
          </div>
          <Switch checked={consent.status === "ACTIVE"} onCheckedChange={(value) => void update(consent.consentType, value)} />
        </div>
      ))}
    </div>
  );
}
