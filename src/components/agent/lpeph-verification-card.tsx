/**
 * [INPUT]: depends on apiJson, formatDate, auth/license-verification endpoint, and basic UI controls
 * [OUTPUT]: exports LpephVerificationCard and LpephVerificationData for the application and agent profile screens
 * [POS]: shared client card that collects one LPEPH criteria + registration number and displays the fetched profile
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BadgeCheck, Building2, CheckCircle2, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";

export type LpephVerificationData = {
  status: string;
  category: string | null;
  registrationNumber: string | null;
  verifiedName: string | null;
  verifiedFirm: string | null;
  verifiedFirmNo: string | null;
  verifiedAt: Date | string | null;
  expiresAt: Date | string | null;
  photoUrl: string | null;
  reason: string | null;
};

type Category = "FIRM" | "MEMBER" | "NEGOTIATOR";

const CATEGORY_OPTIONS: Array<{ value: Category; label: string; placeholder: string }> = [
  { value: "FIRM", label: "Firm", placeholder: "e.g. E (3) 1234" },
  { value: "MEMBER", label: "Member", placeholder: "e.g. PEA4357" },
  { value: "NEGOTIATOR", label: "Negotiator", placeholder: "e.g. REN 12345" },
];

function categoryLabel(category: string | null): string {
  return CATEGORY_OPTIONS.find((option) => option.value === category)?.label ?? "Negotiator";
}

function initials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function isActive(view: LpephVerificationData): boolean {
  if (view.status !== "VERIFIED") return false;
  if (!view.expiresAt) return false;
  return new Date(view.expiresAt).getTime() > Date.now();
}

export function LpephVerificationCard({ data }: { data: LpephVerificationData }) {
  const router = useRouter();
  const [view, setView] = useState<LpephVerificationData>(data);
  const [showForm, setShowForm] = useState(!isActive(data));
  const [category, setCategory] = useState<Category>((data.category as Category | null) ?? "NEGOTIATOR");
  const [registrationNumber, setRegistrationNumber] = useState(data.registrationNumber ?? "");
  const [busy, setBusy] = useState(false);

  const active = isActive(view);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await apiJson<{ result: LpephVerificationData }>(
        "/api/agent/license-verification",
        { method: "POST", body: JSON.stringify({ category, registrationNumber }) },
        "Could not verify the registration.",
      );
      setView(response.result);
      if (response.result.status === "VERIFIED") {
        setShowForm(false);
        toast.success("LPEPH verification complete", { description: "Your registration details were fetched from the LPEPH public register." });
      } else {
        toast.error(response.result.reason || "Verification did not complete.");
      }
      router.refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not verify the registration."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border bg-card p-5" aria-label="LPEPH verification">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-serif text-base font-semibold">LPEPH verification</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Choose one criteria and enter your registration number. We fetch the profile directly from the LPEPH public register.
          </p>
        </div>
        {active ? (
          <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">
            <BadgeCheck className="mr-1 h-3 w-3" /> Verified
          </Badge>
        ) : view.status === "REJECTED" || view.status === "ERROR" ? (
          <Badge variant="outline" className="border-destructive/40 bg-destructive/10 text-destructive">
            <ShieldAlert className="mr-1 h-3 w-3" /> {view.status === "ERROR" ? "Check failed" : "Not verified"}
          </Badge>
        ) : null}
      </div>

      {active && !showForm && (
        <div className="mt-4 rounded-lg border bg-muted/30 p-4">
          <div className="flex items-start gap-3">
            {view.photoUrl ? (
              <Image
                src={view.photoUrl}
                alt={`LPEPH photo of ${view.verifiedName ?? "registrant"}`}
                width={56}
                height={56}
                className="size-14 shrink-0 rounded-full border object-cover"
              />
            ) : (
              <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-charcoal text-sm font-semibold text-white" aria-hidden="true">
                {initials(view.verifiedName ?? "LP")}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{view.verifiedName ?? "Verified registration"}</p>
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Building2 className="size-3.5" /> {categoryLabel(view.category)}
                {view.registrationNumber ? ` · ${view.registrationNumber}` : ""}
              </p>
              {view.verifiedFirm && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {view.verifiedFirm}{view.verifiedFirmNo ? ` · ${view.verifiedFirmNo}` : ""}
                </p>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                Checked {view.verifiedAt ? formatDate(view.verifiedAt) : "today"}
                {view.expiresAt ? ` · valid until ${formatDate(view.expiresAt)}` : ""}
              </p>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(true)}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Change registration
            </Button>
          </div>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
          {view.reason && (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">
              {view.reason}
            </p>
          )}
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">Choose one criteria</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {CATEGORY_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${category === option.value ? "border-bronze bg-bronze-50 text-bronze-dark" : "bg-background"}`}
                >
                  <input
                    type="radio"
                    name="license-category"
                    value={option.value}
                    checked={category === option.value}
                    onChange={() => setCategory(option.value)}
                    disabled={busy}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-2">
            <Label htmlFor="lpeph-registration-number">Registration number</Label>
            <Input
              id="lpeph-registration-number"
              required
              minLength={3}
              maxLength={60}
              value={registrationNumber}
              onChange={(event) => setRegistrationNumber(event.target.value)}
              placeholder={CATEGORY_OPTIONS.find((option) => option.value === category)?.placeholder}
              disabled={busy}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Only the registration number is needed. Profile details are fetched automatically.</p>
            <Button type="submit" disabled={busy} className="bg-bronze text-white hover:bg-bronze-dark">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
              {busy ? "Checking LPEPH..." : "Verify with LPEPH"}
            </Button>
          </div>
        </form>
      )}

      {!showForm && active && (
        <p className="mt-3 text-xs text-emerald-700">
          Registration checked against the LPEPH public register — {view.verifiedAt ? formatDate(view.verifiedAt) : "today"}.
        </p>
      )}
    </section>
  );
}
