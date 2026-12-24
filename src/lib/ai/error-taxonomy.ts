/**
 * [INPUT]: no runtime or database dependencies
 * [OUTPUT]: exports AiErrorCategory, AiErrorClassification, classifyAiError and isRetryableAiCategory
 * [POS]: shared AI error taxonomy used by runtime ledger, discovery retries, test results and diagnostics
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export type AiErrorCategory =
  | "config"
  | "auth"
  | "rate_limit"
  | "upstream"
  | "network"
  | "timeout"
  | "cancelled"
  | "invalid_request"
  | "empty"
  | "unknown";

export type AiErrorClassification = {
  category: AiErrorCategory;
  retryable: boolean;
  status?: number;
};

const RETRYABLE: ReadonlySet<AiErrorCategory> = new Set(["rate_limit", "upstream", "network", "timeout"]);

export function isRetryableAiCategory(category: AiErrorCategory): boolean {
  return RETRYABLE.has(category);
}

function messageOf(error: unknown, fallback = ""): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message || fallback;
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") {
    return (error as { message: string }).message;
  }
  return fallback;
}

/** Classify a thrown AI error or error text into the canonical retryable/UI/ledger taxonomy. */
export function classifyAiError(error: unknown, fallback = ""): AiErrorClassification {
  const message = messageOf(error, fallback);
  const lower = message.toLowerCase();
  const statusMatch = message.match(/\bHTTP (\d{3})\b/);
  const status = statusMatch ? Number(statusMatch[1]) : undefined;
  const finish = (category: AiErrorCategory): AiErrorClassification => ({
    category,
    retryable: isRetryableAiCategory(category),
    ...(status !== undefined ? { status } : {}),
  });

  if (/stopped by the user|cancelled|canceled|\babort(?:ed)?\b|abort ?error/i.test(lower)) return finish("cancelled");
  if (/timeout|timed out|etimedout|did not respond within|deadline exceeded/i.test(lower)) return finish("timeout");
  if (
    /not configured|not set up|no ai provider|missing:|base url is not configured|api key.*required|add the .* api key|no model listing api|public https url|private or local address|resolves to a private|external url must use https|external url is invalid/i.test(lower)
  ) {
    return finish("config");
  }
  if (/returned an empty completion|empty completion|empty model list/i.test(lower)) return finish("empty");
  if (status === 401 || status === 403) return finish("auth");
  if (status === 429) return finish("rate_limit");
  if (status === 408) return finish("timeout");
  if (status !== undefined && status >= 500) return finish("upstream");
  if (status !== undefined && status >= 400) return finish("invalid_request");
  if (/invalid[_ ]api[_ ]key|incorrect api key|unauthori[sz]ed|authentication|permission denied|forbidden/i.test(lower)) return finish("auth");
  if (/rate[ _-]?limit|too many requests/i.test(lower)) return finish("rate_limit");
  if (/econnrefused|econnreset|enotfound|eai_again|fetch failed|could not reach|network error|socket hang up|dns|host could not be resolved|host not found/i.test(lower)) {
    return finish("network");
  }
  if (/service unavailable|bad gateway|overloaded|provider outage|upstream/i.test(lower)) return finish("upstream");
  return finish("unknown");
}
