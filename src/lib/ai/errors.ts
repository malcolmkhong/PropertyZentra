/**
 * [INPUT]: no runtime dependencies; pure AI error-redaction helpers
 * [OUTPUT]: exports redactAiError and safeProviderError
 * [POS]: shared error boundary for AI adapters, discovery and runtime; removes URLs and credential-looking tokens before persistence or display
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

const URL_PATTERN = /https?:\/\/[^\s"'<>]+/gi;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi;
const SECRET_PATTERN = /\bsk-[A-Za-z0-9_-]{8,}\b/g;

/** Remove full request URLs and credential-looking tokens from an external error message. */
export function redactAiError(message: string, maxLength = 300): string {
  return String(message ?? "")
    .replace(URL_PATTERN, "<endpoint>")
    .replace(BEARER_PATTERN, "Bearer <redacted>")
    .replace(SECRET_PATTERN, "<redacted>")
    .trim()
    .slice(0, maxLength);
}
