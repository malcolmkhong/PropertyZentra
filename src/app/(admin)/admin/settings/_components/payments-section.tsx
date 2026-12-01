"use client";

import { CreditCard, Landmark, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SettingField } from "./setting-field";

const STRIPE_KEYS = ["paymentsStripeEnabled", "paymentsStripeSecretKey", "paymentsStripePublishableKey", "paymentsStripeWebhookSecret"];
const IPAY88_KEYS = ["paymentsIpay88Enabled", "paymentsIpay88MerchantCode", "paymentsIpay88MerchantKey", "paymentsIpay88Sandbox"];
const POLICY_KEYS = ["creditsEnabled", "creditsWelcomeGrantSen", "creditsUsdToMyrRate", "creditsExemptRoles", "creditsPackagesSen"];

const LABELS: Record<string, string> = {
  creditsEnabled: "Credit system enabled",
  creditsWelcomeGrantSen: "Welcome grant (sen)",
  creditsUsdToMyrRate: "USD→MYR rate for usage billing",
  creditsExemptRoles: "Roles exempt from deduction",
  creditsPackagesSen: "Credit packages (creditsSen:priceSen)",
  paymentsStripeEnabled: "Stripe enabled",
  paymentsStripeSecretKey: "Stripe secret key (sk_...)",
  paymentsStripePublishableKey: "Stripe publishable key (pk_...)",
  paymentsStripeWebhookSecret: "Stripe webhook signing secret (whsec_...)",
  paymentsIpay88Enabled: "iPay88 enabled",
  paymentsIpay88MerchantCode: "iPay88 merchant code",
  paymentsIpay88MerchantKey: "iPay88 merchant key",
  paymentsIpay88Sandbox: "iPay88 sandbox mode",
};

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
  const present = (key: string) => rows.some((r) => r.key === key);
  const stripeConfigured = (values["paymentsStripeSecretKey"] ?? "").trim().length > 0;
  const ipay88Configured = (values["paymentsIpay88MerchantCode"] ?? "").trim().length > 0 && (values["paymentsIpay88MerchantKey"] ?? "").trim().length > 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Credit policy */}
      <div className="flex flex-col gap-3">
        <p className="text-sm font-semibold">Credit policy</p>
        <div className="grid gap-3 md:grid-cols-2">
          {POLICY_KEYS.filter(present).map((k) => (
            <SettingField key={k} rowKey={k} label={LABELS[k] ?? k} value={values[k] ?? ""} onChange={(v) => setValue(k, v)} />
          ))}
        </div>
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
          {STRIPE_KEYS.filter(present).map((k) => (
            <SettingField key={k} rowKey={k} label={LABELS[k] ?? k} value={values[k] ?? ""} onChange={(v) => setValue(k, v)} secret={k.endsWith("SecretKey") || k.endsWith("Secret")} />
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
          {IPAY88_KEYS.filter(present).map((k) => (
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
