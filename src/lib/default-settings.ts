/**
 * Default platform settings for the credits / payments / AI permission
 * features. Rows are lazily created on first settings page load so the admin
 * UI always has all fields present (the settings PUT endpoint only updates
 * existing rows).
 */
import { db } from "@/lib/db";
import { DEFAULT_MATRIX, MATRIX_SETTING_KEY } from "@/lib/ai/permission-catalog";

export const FEATURE_SETTING_KEYS = [
  { key: "creditsEnabled", value: "true", group: "credits", label: "Credit system enabled" },
  { key: "creditsWelcomeGrantSen", value: "500", group: "credits", label: "Welcome grant (sen)" },
  { key: "creditsUsdToMyrRate", value: "4.70", group: "credits", label: "USD→MYR rate for usage billing" },
  { key: "creditsExemptRoles", value: "ADMIN", group: "credits", label: "Roles exempt from deduction (comma separated)" },
  { key: "creditsPackagesSen", value: "500:500,2000:2000,5000:4500,10000:8500", group: "credits", label: "Credit packages (creditsSen:priceSen, comma separated)" },
  { key: "paymentsStripeEnabled", value: "false", group: "credits", label: "Stripe enabled" },
  { key: "paymentsStripeSecretKey", value: "", group: "credits", label: "Stripe secret key (sk_...)" },
  { key: "paymentsStripePublishableKey", value: "", group: "credits", label: "Stripe publishable key (pk_...)" },
  { key: "paymentsStripeWebhookSecret", value: "", group: "credits", label: "Stripe webhook signing secret (whsec_...)" },
  { key: "paymentsIpay88Enabled", value: "false", group: "credits", label: "iPay88 enabled" },
  { key: "paymentsIpay88MerchantCode", value: "", group: "credits", label: "iPay88 merchant code" },
  { key: "paymentsIpay88MerchantKey", value: "", group: "credits", label: "iPay88 merchant key" },
  { key: "paymentsIpay88Sandbox", value: "true", group: "credits", label: "iPay88 sandbox mode" },
] as const;

/** Idempotently create any missing feature settings rows. */
export async function ensureFeatureSettings(): Promise<void> {
  const existing = await db.setting.findMany({
    where: { key: { in: [...FEATURE_SETTING_KEYS.map((k) => k.key), MATRIX_SETTING_KEY] } },
    select: { key: true },
  });
  const have = new Set(existing.map((r) => r.key));
  const missing = FEATURE_SETTING_KEYS.filter((k) => !have.has(k.key));
  if (missing.length > 0) {
    await db.setting.createMany({ data: missing.map((k) => ({ key: k.key, value: k.value, group: k.group, label: k.label })) });
  }
  if (!have.has(MATRIX_SETTING_KEY)) {
    await db.setting.create({
      data: { key: MATRIX_SETTING_KEY, value: JSON.stringify(DEFAULT_MATRIX), group: "ai", label: "AI permission matrix" },
    });
  }
}
