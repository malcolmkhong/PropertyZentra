"use client";

/** Account consent controls for AI memory, analytics and cross-border processing. */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { apiJson, errorMessage } from "@/lib/core/api-client";

type Consent = { consentType: string; status: string; policyVersion: string | null; grantedAt: string | null; withdrawnAt: string | null };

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

  useEffect(() => { void load(); }, [load]);

  async function update(consentType: string, active: boolean) {
    try {
      const result = await apiJson<{ ok: boolean; error?: string }>("/api/account/consent", {
        method: "PUT",
        body: JSON.stringify({ consentType, active, policyVersion: "2026-12-13" }),
      });
      if (!result.ok) throw new Error(result.error ?? "Could not update consent");
      toast.success(active ? "Consent enabled" : "Consent withdrawn");
      await load();
    } catch (e) {
      toast.error(errorMessage(e, "Could not update consent"));
    }
  }

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-xl font-semibold">AI consent</h1>
        <p className="text-sm text-muted-foreground">Choose how PropertyZentra may use details you share with the assistant.</p>
      </div>
      {error && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {consents.map((consent) => (
        <div key={consent.consentType} className="flex items-start justify-between gap-4 rounded-lg border p-4">
          <div className="grid gap-1">
            <p className="text-sm font-medium">{consent.consentType.replaceAll("_", " ")}</p>
            <Badge variant={consent.status === "ACTIVE" ? "default" : "secondary"}>{consent.status}</Badge>
            <p className="text-xs text-muted-foreground">Policy {consent.policyVersion ?? "not set"}</p>
          </div>
          <Switch checked={consent.status === "ACTIVE"} onCheckedChange={(value) => void update(consent.consentType, value)} />
        </div>
      ))}
    </div>
  );
}
