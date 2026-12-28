/**
 * [INPUT]: depends on map provider ids, AI provider id guards, provider config key and credit price rules
 * [OUTPUT]: exports setting validators, blocked-key set, redaction and audit-value helpers
 * [POS]: shared validation layer for settings API and AI tools; accepts static and custom_<providerKey> AI provider ids
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * One copy so the admin UI and the AI assistant always validate settings the same way.
 */
import { MAP_PROVIDER_IDS } from "@/lib/map/map-providers";
import { AI_PROVIDER_IDS, DEFAULT_CREDIT_PRICE_KEY, MAX_SEN_PER_1K, MODEL_CREDIT_PRICES_KEY, isAiProviderId, modelCreditPricesViolation } from "@/lib/ai/providers";
import { PROVIDER_CONFIG_KEY, maskApiKey } from "@/lib/ai/provider-config";
import { DEMO_MANIFEST_SETTING_KEY } from "@/lib/services/demo-data-manifest";
import { ASSISTANTS_SETTING_KEY } from "@/lib/ai/assistants/types";
import { DAILY_BONUS_KEY } from "@/lib/payments/credits";
import { AI_INCIDENT_SETTING_KEY } from "@/lib/ai/ai-incident";
import { VIEWING_DAILY_CAPS_KEY } from "@/lib/appointments/appointment-rules";
import { isSecretSettingKey, SECRET_SETTING_MASK, redactSettingValue } from "./settings-secrets";
import { PIPELINE_STATUS_SETTING_KEY, tryParseFlag, tryParseInt } from "@/lib/core/validation";
export { isSecretSettingKey, SECRET_SETTING_MASK, redactSettingValue } from "./settings-secrets";

/** Where each blocked row is managed — shown when someone tries to save it through the generic settings path */
export const BLOCKED_SETTING_OWNERS: Record<string, string> = {
  [PROVIDER_CONFIG_KEY]: "Settings → AI provider",
  aiApiKey: "Settings → AI provider",
  [DEMO_MANIFEST_SETTING_KEY]: "Settings → Danger zone",
  [ASSISTANTS_SETTING_KEY]: "AI & Automation → Assistants",
  [DAILY_BONUS_KEY]: "Users → extra daily AI messages",
  [AI_INCIDENT_SETTING_KEY]: "the AI incident monitor (automatic)",
  // literal: NEW_MATCH_QUEUE_KEY (services/new-match-queue.ts) imports db
  newMatchQueue: "kept by the platform (new-match notifications)",
  [PIPELINE_STATUS_SETTING_KEY]: "the pipeline status monitor (automatic)",
};

export const BLOCKED_SETTING_KEYS = new Set<string>(Object.keys(BLOCKED_SETTING_OWNERS));

/** Value written to audit logs and AI tool summaries — every secret-like key masked */
export function auditSettingValue(key: string, value: string): string {
  return isSecretSettingKey(key) ? maskApiKey(value) : value;
}

const flag = (key: string) => (v: string) => (tryParseFlag(v) === null || tryParseFlag(v) === undefined ? `${key} must be true or false` : null);
const wholeNumber = (key: string, min: number, max: number) => (v: string) => {
  const parsed = tryParseInt(v, min, max);
  return parsed !== undefined && parsed !== null ? null : `${key} must be a whole number from ${min} to ${max}`;
};
const imagePath = (key: string) => (v: string) =>
  v === "" || (/^(https:\/\/\S+|\/(uploads|images|api\/media)\/\S+)$/i.test(v) && v.length <= 500)
    ? null
    : `${key} must be empty, an /api/media/ or /uploads/ or /images/ path, or a https image URL (max 500 characters)`;

/** Per-key validators: keep map + AI settings inside the curated registries */
export const SETTING_VALIDATORS: Record<string, (v: string) => string | null> = {
  // Settings page switches and curated choices (settings-editor / setting-field / automation-section)
  aiAutoPublish: flag("aiAutoPublish"),
  creditsEnabled: flag("creditsEnabled"),
  paymentsStripeEnabled: flag("paymentsStripeEnabled"),
  paymentsIpay88Enabled: flag("paymentsIpay88Enabled"),
  paymentsIpay88Sandbox: flag("paymentsIpay88Sandbox"),
  approvalPolicy: (v) => (["ALL_AI_CONTENT", "AUTO_PUBLISH"].includes(v) ? null : "approvalPolicy must be ALL_AI_CONTENT or AUTO_PUBLISH"),
  currency: (v) => (/^[A-Z]{3}$/.test(v) ? null : "currency must be a 3-letter currency code such as MYR, USD or SGD"),
  listingExpiryDays: wholeNumber("listingExpiryDays", 1, 3650),
  featuredSlots: wholeNumber("featuredSlots", 0, 100),
  retentionMemoryDeletedDays: wholeNumber("retentionMemoryDeletedDays", 1, 3650),
  retentionMemoryExpiredDays: wholeNumber("retentionMemoryExpiredDays", 1, 3650),
  retentionAuditDays: wholeNumber("retentionAuditDays", 1, 3650),
  retentionUsageDays: wholeNumber("retentionUsageDays", 1, 3650),
  retentionConsentDays: wholeNumber("retentionConsentDays", 1, 3650),
  retentionChatHistoryDays: wholeNumber("retentionChatHistoryDays", 1, 3650),
  retentionChatArchiveDays: wholeNumber("retentionChatArchiveDays", 1, 3650),
  heroImage: imagePath("heroImage"),
  heroImageSecondary: imagePath("heroImageSecondary"),

  mapProvider: (v) =>
    (MAP_PROVIDER_IDS as readonly string[]).includes(v)
      ? null
      : `Invalid mapProvider "${v}". Allowed values: ${MAP_PROVIDER_IDS.join(", ")}`,
  mapProviderApiKey: (v) => (v.length <= 200 ? null : "mapProviderApiKey must be at most 200 characters"),
  aiProvider: (v) =>
    isAiProviderId(v)
      ? null
      : `Invalid aiProvider "${v}". Allowed values: ${AI_PROVIDER_IDS.join(", ")}, or a custom_<providerKey> custom provider`,
  aiApiKey: (v) => (v.length <= 500 ? null : "aiApiKey must be at most 500 characters"),
  aiBaseUrl: (v) =>
    (v === "" || (/^https:\/\/\S+$/i.test(v) && v.length <= 500))
      ? null
      : "aiBaseUrl must be empty or a https URL (max 500 characters)",
  aiModel: (v) => (v.length <= 200 ? null : "aiModel must be at most 200 characters"),
  aiNetworkAccess: (v) => (["true", "false"].includes(v) ? null : "aiNetworkAccess must be true or false"),
  aiCustomFlavor: (v) => (["openai", "anthropic"].includes(v) ? null : "aiCustomFlavor must be openai or anthropic"),
  aiModelsCache: (v) => {
    if (v.length > 100_000) return "aiModelsCache exceeds 100k characters";
    try {
      const parsed = JSON.parse(v || "{}") as { models?: unknown };
      if (!Array.isArray(parsed.models ?? [])) return "aiModelsCache must be JSON with a models array";
      return null;
    } catch {
      return "aiModelsCache must be valid JSON";
    }
  },
  aiPermissionMatrix: (v) => {
    if (v.length > 20_000) return "aiPermissionMatrix exceeds 20k characters";
    try {
      const parsed = JSON.parse(v || "{}") as Record<string, unknown>;
      for (const [k, val] of Object.entries(parsed)) {
        if (val !== "ALLOWED" && val !== "APPROVAL" && val !== "FORBIDDEN") {
          return `aiPermissionMatrix has invalid decision "${String(val)}" for ${k}`;
        }
      }
      return null;
    } catch {
      return "aiPermissionMatrix must be valid JSON";
    }
  },
  creditsUsdToMyrRate: (v) => {
    const parsed = Number(v);
    return Number.isFinite(parsed) && parsed > 0 && parsed < 100 ? null : "creditsUsdToMyrRate must be a positive number below 100";
  },
  creditsWelcomeGrantSen: (v) => {
    const parsed = Number(v);
    return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100_000_000 ? null : "creditsWelcomeGrantSen must be a non-negative integer (sen)";
  },
  creditsDailyFreeMessages: wholeNumber("creditsDailyFreeMessages", 0, 1000),
  creditsExemptRoles: (v) => (/^[A-Z_,\s]*$/.test(v) ? null : "creditsExemptRoles must be a comma-separated list of roles (ADMIN, AGENT, USER)"),
  creditsPackagesSen: (v) => {
    if (v.trim() === "") return null;
    for (const pair of v.split(",")) {
      const parts = pair.trim().split(":");
      if (parts.length !== 2 || !Number.isInteger(Number(parts[0])) || !Number.isInteger(Number(parts[1]))) {
        return "creditsPackagesSen must be comma-separated creditsSen:priceSen integer pairs";
      }
    }
    return null;
  },
  // AI chat credit prices (sen per 1,000 tokens) — Settings → AI provider → Credit prices
  [MODEL_CREDIT_PRICES_KEY]: modelCreditPricesViolation,
  [DEFAULT_CREDIT_PRICE_KEY]: wholeNumber(DEFAULT_CREDIT_PRICE_KEY, 0, MAX_SEN_PER_1K),
  tierAssignments: (v) => {
    try {
      const parsed = JSON.parse(v || "{}") as Record<string, unknown>;
      const invalid = Object.values(parsed).some((val) => typeof val !== "string");
      return invalid ? "tierAssignments values must be strings" : null;
    } catch {
      return "tierAssignments must be valid JSON";
    }
  },
  tierDefaults: (v) => {
    try {
      const parsed = JSON.parse(v || "{}") as Record<string, unknown>;
      const invalid = Object.entries(parsed).some(([key, val]) => !["USER", "AGENT"].includes(key) || typeof val !== "string");
      return invalid ? 'tierDefaults must be JSON with "USER" and/or "AGENT" string values' : null;
    } catch {
      return "tierDefaults must be valid JSON";
    }
  },
  [VIEWING_DAILY_CAPS_KEY]: (v) => {
    if (v.length > 2000) return "viewingDailyCaps exceeds 2k characters";
    try {
      const parsed = JSON.parse(v || "{}") as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "viewingDailyCaps must be a JSON object";
      const invalid = Object.values(parsed).some((cap) => !Number.isInteger(cap) || Number(cap) < 0 || Number(cap) > 1000);
      return invalid ? "viewingDailyCaps values must be whole numbers from 0 to 1000" : null;
    } catch {
      return "viewingDailyCaps must be valid JSON";
    }
  },
  tierCatalog: (v) => {
    if (v.length > 20_000) return "tierCatalog exceeds 20k characters";
    try {
      JSON.parse(v || "{}") as Record<string, unknown>;
      return null;
    } catch {
      return "tierCatalog must be valid JSON";
    }
  },
};

/** null = valid; otherwise the human-readable violation */
export function validateSettingValue(key: string, value: string): string | null {
  return SETTING_VALIDATORS[key]?.(value) ?? null;
}