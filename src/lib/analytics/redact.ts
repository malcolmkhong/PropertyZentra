/**
 * [INPUT]: no runtime dependencies; receives strings and content payloads before PostHog capture
 * [OUTPUT]: exports redactSecrets, sanitizeContent, sanitizeUrlForAnalytics and sanitizePostHogProperties
 * [POS]: redaction boundary for AI diagnostics and event properties; API keys, bearer tokens and URL credentials are removed while metadata stays useful
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

const SECRET_PATTERNS: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\bsk-[A-Za-z0-9_-]{8,}\b/g,
  /\bphc_[A-Za-z0-9_-]{8,}\b/g,
  /\bphx_[A-Za-z0-9_-]{8,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\b(?:api[_-]?key|access[_-]?token|secret|password|passwd|authorization)\s*[:=]\s*["']?[^\s"',;]{4,}/gi,
  /\bhttps?:\/\/[^\s/@:]+:[^\s/@]+@/gi,
];

const SENSITIVE_KEY = /(?:api[_-]?key|secret|password|passwd|token|authorization|cookie|credential)/i;
const MAX_STRING = 12000;
const MAX_DEPTH = 6;
const MAX_ARRAY = 60;

export function redactSecrets(input: string): string {
  let output = input;
  for (const pattern of SECRET_PATTERNS) output = output.replace(pattern, (match) => (match.includes("http") ? "https://[redacted]@" : "[redacted]"));
  return output;
}

/** Recursively redact values and cap size so an AI diagnostic cannot carry an unbounded payload. */
export function sanitizeContent(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactSecrets(value).slice(0, MAX_STRING);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY).map((item) => sanitizeContent(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, MAX_ARRAY)) {
      out[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : sanitizeContent(item, depth + 1);
    }
    return out;
  }
  return String(value).slice(0, MAX_STRING);
}

/** Strip query strings, hashes and credentials from a URL before it enters analytics. */
export function sanitizeUrlForAnalytics(input: string | undefined | null): string | undefined {
  if (!input) return undefined;
  try {
    const url = new URL(input);
    return `${url.origin}${url.pathname}`;
  } catch {
    return undefined;
  }
}

/** Sanitize URL-like known properties on a PostHog event. */
export function sanitizePostHogProperties(properties: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...properties };
  for (const key of ["$current_url", "$referrer", "$initial_current_url", "$initial_referrer", "$referring_domain", "$pathname"]) {
    if (typeof out[key] === "string") {
      if (key === "$pathname") out[key] = out[key].split("?")[0].split("#")[0];
      else if (key === "$referring_domain") out[key] = out[key];
      else out[key] = sanitizeUrlForAnalytics(out[key] as string);
    }
  }
  delete out.$set;
  delete out.$set_once;
  delete out.$ip;
  return out;
}
