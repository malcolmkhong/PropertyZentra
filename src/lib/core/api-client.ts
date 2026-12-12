/** Typed JSON fetch for client screens: one place for headers, body parsing and API error messages. */

/** Error thrown by `apiJson` for a non-2xx response; `kind` carries the API's optional error category. */
export class ApiError extends Error {
  status: number;
  kind?: string;
  constructor(message: string, status: number, kind?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.kind = kind;
  }
}

/**
 * Fetches `url` as JSON. On a non-2xx response throws `ApiError` with the response's `error` text,
 * else `fallbackError`, else "Request failed (status)".
 */
export async function apiJson<T>(url: string, init?: RequestInit, fallbackError?: string): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string; kind?: string } & T;
  if (!res.ok) throw new ApiError(data.error || fallbackError || `Request failed (${res.status})`, res.status, data.kind);
  return data;
}

/**
 * Message for a failed `apiJson` call that tells API errors from connection failures:
 * the API's message for an `ApiError`, else `networkMessage` (the request got no response).
 */
export function apiErrorMessage(e: unknown, networkMessage: string): string {
  return e instanceof ApiError ? e.message : networkMessage;
}

/** Message for a caught error: the error's own message, else `fallback`. */
export function errorMessage(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}
