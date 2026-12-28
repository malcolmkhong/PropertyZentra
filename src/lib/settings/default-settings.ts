/**
 * [INPUT]: depends on Prisma Setting, AI limit defaults, data-retention cutoffs and archive retention/expiry settings
 * [OUTPUT]: exports FEATURE_SETTING_KEYS and ensureFeatureSettings for lazy default platform Setting rows
 * [POS]: default settings catalog under src/lib/settings; credentials/payments/AI rows share one idempotent seed path
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { DEFAULT_MATRIX, MATRIX_SETTING_KEY } from "@/lib/ai/permission-catalog";
import { AI_LIMIT_SETTINGS } from "@/features/ai-limits";
import { DATA_RETENTION_SETTINGS } from "@/features/data-retention";
import { CHAT_ARCHIVE_EXPIRY_SETTING, CHAT_ARCHIVE_RETENTION_SETTING } from "@/features/archive/retention";

export const FEATURE_SETTING_KEYS = [
  ...AI_LIMIT_SETTINGS.map((setting) => ({ ...setting, group: "ai-limits" })),
  ...DATA_RETENTION_SETTINGS.map((setting) => ({ ...setting, group: "retention" })),
  { ...CHAT_ARCHIVE_RETENTION_SETTING, group: "retention" },
  { ...CHAT_ARCHIVE_EXPIRY_SETTING, group: "retention" },
  { key: "creditsEnabled", value: "true", group: "credits", label: "Credit system enabled" },
  { key: "creditsWelcomeGrantSen", value: "500", group: "credits", label: "Welcome grant (sen)" },
  { key: "creditsUsdToMyrRate", value: "4.70", group: "credits", label: "USD→MYR rate (AI credit price floor)" },
  { key: "creditsExemptRoles", value: "ADMIN,AGENT", group: "credits", label: "Roles exempt from deduction (comma separated)" },
  { key: "creditsDailyFreeMessages", value: "10", group: "credits", label: "Free AI chat messages per member per day (Malaysia time; 0 = off)" },
  { key: "creditsDefaultSenPer1kTokens", value: "1", group: "credits", label: "AI chat price for fast models without their own price (sen per 1,000 tokens)" },
  { key: "aiModelCreditPrices", value: "{}", group: "credits", label: "AI chat price per model (sen per 1,000 tokens, set in Settings → AI provider)" },
  { key: "creditsPackagesSen", value: "500:500,2000:2000,5000:4500,10000:8500", group: "credits", label: "Credit packages (creditsSen:priceSen, comma separated)" },
  { key: "paymentsStripeEnabled", value: "false", group: "credits", label: "Stripe enabled" },
  { key: "paymentsStripeSecretKey", value: "", group: "credits", label: "Stripe secret key (sk_...)" },
  { key: "paymentsStripePublishableKey", value: "", group: "credits", label: "Stripe publishable key (pk_...)" },
  { key: "paymentsStripeWebhookSecret", value: "", group: "credits", label: "Stripe webhook signing secret (whsec_...)" },
  { key: "paymentsIpay88Enabled", value: "false", group: "credits", label: "iPay88 enabled" },
  { key: "paymentsIpay88MerchantCode", value: "", group: "credits", label: "iPay88 merchant code" },
  { key: "paymentsIpay88MerchantKey", value: "", group: "credits", label: "iPay88 merchant key" },
  { key: "paymentsIpay88Sandbox", value: "true", group: "credits", label: "iPay88 sandbox mode" },
  { key: "tierAssignments", value: "{}", group: "tiers", label: "Tier assignments (JSON: userId → tier)" },
  { key: "tierDefaults", value: '{"USER":"Basic","AGENT":"Basic"}', group: "tiers", label: "Default tier by role (JSON)" },
  {
    key: "viewingDailyCaps",
    value: '{"Basic":5,"Advanced":10,"Investor":20}',
    group: "tiers",
    label: "Online viewing requests per member per Malaysia day, by tier (JSON)",
  },
  {
    key: "tierCatalog",
    value: JSON.stringify({
      USER: {
        Basic: { label: "Basic", summary: "Free member access.", benefits: ["10 AI messages a day", "Saved homes, searches and alerts", "Contact listing agents"], next: "Advanced", nextHow: "Invite 3 friends who become active" },
        Advanced: { label: "Advanced", summary: "For regular property searchers.", benefits: ["20 AI messages a day", "Higher saved-item limits", "More daily agent contacts"], next: "Investor", nextHow: "Join the Investor tier" },
        Investor: { label: "Investor", summary: "Premium market tools.", benefits: ["50 AI messages a day", "Market reports and investment tools", "Watchlists and area insights"], next: undefined, nextHow: undefined },
      },
      AGENT: {
        Basic: { label: "Basic", summary: "Free agent access.", benefits: ["10 listings", "20 AI messages a day", "Enquiries on your own listings"], next: "Pro", nextHow: "Upgrade to Pro" },
        Pro: { label: "Pro", summary: "For active agents.", benefits: ["60 listings", "100 AI messages a day", "Listing insights and featured credits"], next: "Premium", nextHow: "Upgrade to Premium" },
        Premium: { label: "Premium", summary: "For high-volume agents.", benefits: ["200 listings", "300 AI messages a day", "Team access and area reports"], next: undefined, nextHow: undefined },
      },
    }),
    group: "tiers",
    label: "Tier benefits catalog (JSON)",
  },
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
