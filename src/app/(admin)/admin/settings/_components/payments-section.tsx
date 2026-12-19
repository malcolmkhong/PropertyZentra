"use client";

import { useState } from "react";
import { CreditCard, Landmark, Info, PackagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SettingField } from "./setting-field";
import { SECRET_SETTING_MASK } from "@/lib/settings/settings-secrets";

const STRIPE_KEYS = ["paymentsStripeEnabled", "paymentsStripeSecretKey", "paymentsStripePublishableKey", "paymentsStripeWebhookSecret"];
const IPAY88_KEYS = ["paymentsIpay88Enabled", "paymentsIpay88MerchantCode", "paymentsIpay88MerchantKey", "paymentsIpay88Sandbox"];
const POLICY_KEYS = ["creditsEnabled", "creditsWelcomeGrantSen", "creditsDailyFreeMessages", "creditsUsdToMyrRate", "creditsExemptRoles"];

/** Every setting key edited in the Credits & payments section. */
export const PAYMENT_SETTING_KEYS = [...POLICY_KEYS, "creditsPackagesSen", ...STRIPE_KEYS, ...IPAY88_KEYS];

const LABELS: Record<string, string> = {
  creditsEnabled: "Credit system enabled",
  creditsWelcomeGrantSen: "Welcome grant (sen)",
  creditsDailyFreeMessages: "Free AI messages per member per day (Malaysia time; 0 = off)",
  creditsUsdToMyrRate: "USD→MYR rate (AI credit price floor)",
  creditsExemptRoles: "Roles exempt from deduction",
  paymentsStripeEnabled: "Stripe enabled",
  paymentsStripeSecretKey: "Stripe secret key (sk_...)",
  paymentsStripePublishableKey: "Stripe publishable key (pk_...)",
  paymentsStripeWebhookSecret: "Stripe webhook signing secret (whsec_...)",
  paymentsIpay88Enabled: "iPay88 enabled",
  paymentsIpay88MerchantCode: "iPay88 merchant code",
  paymentsIpay88MerchantKey: "iPay88 merchant key",
  paymentsIpay88Sandbox: "iPay88 sandbox mode",
};

type PackageRow = { credits: string; price: string };

function parsePackages(raw: string): PackageRow[] {
  return (raw ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const [credits, price] = p.split(":");
      return { credits: credits ?? "", price: price ?? "" };
    });
}

function serializePackages(rows: PackageRow[]): string {
  return rows
    .filter((r) => r.credits.trim() !== "" && r.price.trim() !== "")
    .map((r) => `${Number(r.credits)}:${Number(r.price)}`)
    .join(",");
}

function senToRm(sen: string): string {
  const n = Number(sen);
  if (!Number.isFinite(n)) return "—";
  return `RM ${(n / 100).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Structured editor for creditsPackagesSen ("creditsSen:priceSen" pairs). */
function CreditPackagesEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [rows, setRows] = useState<PackageRow[]>(() => parsePackages(value));

  function update(next: PackageRow[]) {
    setRows(next);
    onChange(serializePackages(next));
  }

  const incomplete = rows.some((r) => (r.credits.trim() === "") !== (r.price.trim() === ""));

  return (
    <div className="grid gap-1.5">
      <Label>Credit packages buyers can purchase</Label>
      <div className="grid gap-2 rounded-lg border bg-muted/30 p-3">
        {rows.length === 0 && (
          <p className="text-xs text-muted-foreground">No packages configured — buyers see no top-up options. Add one below.</p>
        )}
        {rows.map((row, idx) => {
          const complete = row.credits.trim() !== "" && row.price.trim() !== "";
          return (
            <div key={idx} className="flex flex-wrap items-center gap-2">
              <div className="grid flex-1 gap-1 sm:max-w-45">
                <Label htmlFor={`pkg-credits-${idx}`} className="text-[11px] text-muted-foreground">Credits (sen)</Label>
                <Input
                  id={`pkg-credits-${idx}`}
                  type="number"
                  min={1}
                  aria-label={`Package ${idx + 1} credits in sen`}
                  value={row.credits}
                  onChange={(e) => update(rows.map((r, i) => (i === idx ? { ...r, credits: e.target.value } : r)))}
                  placeholder="e.g. 5000"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="grid flex-1 gap-1 sm:max-w-45">
                <Label htmlFor={`pkg-price-${idx}`} className="text-[11px] text-muted-foreground">Price (sen)</Label>
                <Input
                  id={`pkg-price-${idx}`}
                  type="number"
                  min={1}
                  aria-label={`Package ${idx + 1} price in sen`}
                  value={row.price}
                  onChange={(e) => update(rows.map((r, i) => (i === idx ? { ...r, price: e.target.value } : r)))}
                  placeholder="e.g. 4500"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="min-w-0 flex-1 pt-1 text-xs text-muted-foreground sm:pt-4">
                {complete ? (
                  <span>
                    Buyer pays <span className="font-semibold text-foreground">{senToRm(row.price)}</span> → gets{" "}
                    <span className="font-semibold text-foreground">{senToRm(row.credits)}</span> credit
                    {row.credits !== row.price && (
                      <> ({Number(row.price) > 0 ? `${Math.round((Number(row.credits) / Number(row.price)) * 100) / 100}× value` : "—"})</>
                    )}
                  </span>
                ) : (
                  <span className="italic opacity-70">Fill in both fields…</span>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="mt-1 h-9 w-9 shrink-0 text-destructive hover:bg-destructive/5 hover:text-destructive sm:mt-4"
                aria-label={`Remove package ${idx + 1}`}
                onClick={() => update(rows.filter((_, i) => i !== idx))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          );
        })}
        {incomplete && (
          <p className="text-[11px] text-amber-700">Partially filled packages are not saved until both fields are filled.</p>
        )}
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => update([...rows, { credits: "", price: "" }])}
          >
            <PackagePlus className="h-3.5 w-3.5" /> Add package
          </Button>
        </div>
      </div>
      <p className="font-mono text-[11px] text-muted-foreground">
        creditsPackagesSen = {serializePackages(rows) || "(empty)"}
      </p>
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Amounts are in sen (RM 0.01). A package sells X sen of credit for Y sen of money — e.g. 5000:4500 means “pay RM 45.00, receive RM 50.00 in AI credits”.
      </p>
    </div>
  );
}

/** Credits & payments settings — policy + the two payment gateways. */
export function PaymentsSection({
  rows,
  values,
  setValue,
}: {
  rows: { key: string; label: string | null }[];
  values: Record<string, string>;
  setValue: (key: string, v: string) => void;
}) {
  const hasSetting = (key: string) => rows.some((r) => r.key === key);
  const secretConfigured = (key: string) => (values[key] ?? "") === SECRET_SETTING_MASK;
  const stripeConfigured = secretConfigured("paymentsStripeSecretKey");
  const ipay88Configured = (values["paymentsIpay88MerchantCode"] ?? "").trim().length > 0 && secretConfigured("paymentsIpay88MerchantKey");

  return (
    <div className="flex flex-col gap-5">
      {/* Credit policy */}
      <div className="flex flex-col gap-3">
        <p className="text-sm font-semibold">Credit policy</p>
        <div className="grid gap-3 md:grid-cols-2">
          {POLICY_KEYS.filter(hasSetting).map((k) => (
            <SettingField key={k} rowKey={k} label={LABELS[k] ?? k} value={values[k] ?? ""} onChange={(v) => setValue(k, v)} />
          ))}
        </div>
        {hasSetting("creditsPackagesSen") && (
          <CreditPackagesEditor value={values["creditsPackagesSen"] ?? ""} onChange={(v) => setValue("creditsPackagesSen", v)} />
        )}
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Balances are stored in sen (RM 0.01). AI chat usage is priced from the provider&apos;s USD cost converted at the rate above.
          Accounts with a zero balance automatically receive the welcome grant on their first visit to the credits page.
        </p>
      </div>

      {/* Stripe */}
      <div className="flex flex-col gap-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-center gap-2">
          <CreditCard className="h-4 w-4 text-bronze" />
          <p className="text-sm font-semibold">Stripe Checkout (card payments)</p>
          <Badge variant="outline" className={stripeConfigured ? "border-emerald-600/40 text-emerald-700" : "border-destructive/40 text-destructive"}>
            {stripeConfigured ? "Key present" : "Not configured"}
          </Badge>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {STRIPE_KEYS.filter(hasSetting).map((k) => (
            <SettingField key={k} rowKey={k} label={LABELS[k] ?? k} value={values[k] ?? ""} onChange={(v) => setValue(k, v)} secret={k === "paymentsStripeSecretKey" || k === "paymentsStripeWebhookSecret"} />
          ))}
        </div>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Create a webhook endpoint in your Stripe dashboard pointing to <code className="font-mono">/api/webhooks/stripe</code> for
          <code className="font-mono"> checkout.session.completed</code>, then paste its signing secret above. Credits are granted only after the
          signature-verified webhook arrives.
        </p>
      </div>

      {/* iPay88 */}
      <div className="flex flex-col gap-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Landmark className="h-4 w-4 text-bronze" />
          <p className="text-sm font-semibold">iPay88 (Malaysian online banking / e-wallets)</p>
          <Badge variant="outline" className={ipay88Configured ? "border-emerald-600/40 text-emerald-700" : "border-destructive/40 text-destructive"}>
            {ipay88Configured ? "Credentials present" : "Not configured"}
          </Badge>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {IPAY88_KEYS.filter(hasSetting).map((k) => (
            <SettingField key={k} rowKey={k} label={LABELS[k] ?? k} value={values[k] ?? ""} onChange={(v) => setValue(k, v)} secret={k === "paymentsIpay88MerchantKey"} />
          ))}
        </div>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Register the backend callback URL <code className="font-mono">/api/webhooks/ipay88</code> in the iPay88 merchant portal. Sandbox mode posts
          to iPay88&apos;s test gateway; switch it off for production. Signature mismatches keep the order PENDING for manual review — raw callback
          payloads are always preserved unmodified for audit.
        </p>
      </div>
    </div>
  );
}
