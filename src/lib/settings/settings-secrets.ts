/**
 * [INPUT]: depends on no server modules; pure secret-key classification helpers
 * [OUTPUT]: exports SECRET_SETTING_MASK, isSecretSettingKey and redactSettingValue
 * [POS]: client-safe subset of settings validation used by admin settings components and server code
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
const SECRET_SETTING_KEYS = new Set<string>(["aiApiKey", "paymentsStripeSecretKey", "paymentsStripeWebhookSecret", "paymentsIpay88MerchantKey", "mapProviderApiKey"]);

export function isSecretSettingKey(key: string): boolean {
  return SECRET_SETTING_KEYS.has(key) || /secret|token|password/i.test(key);
}

/** Masked placeholder the settings UI receives for stored secrets; the real value never leaves the server. */
export const SECRET_SETTING_MASK = "••••••••";

/** Value returned to the settings UI: stored secrets are replaced by a mask placeholder. */
export function redactSettingValue(key: string, value: string): string {
  if (!value) return "";
  return isSecretSettingKey(key) || key === "aiApiKey" ? SECRET_SETTING_MASK : value;
}
