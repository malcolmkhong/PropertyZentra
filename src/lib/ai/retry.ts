/**
 * [INPUT]: no runtime or provider dependencies
 * [OUTPUT]: exports withBoundedRetry and RetryOptions
 * [POS]: bounded retry policy helper for safe idempotent discovery/read requests; completion retries stay parameter-only
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export type RetryOptions<T> = {
  /** Total attempts including the first call (clamped to 1..3). */
  attempts?: number;
  delayMs?: number;
  signal?: AbortSignal;
  shouldRetry: (result: T) => boolean;
};

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Stopped by the user"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Stopped by the user"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Run a bounded number of attempts, waiting between retryable results and preserving cancellation. */
export async function withBoundedRetry<T>(work: (attempt: number) => Promise<T>, options: RetryOptions<T>): Promise<T> {
  const attempts = Math.min(3, Math.max(1, options.attempts ?? 2));
  let last: T | undefined;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    last = await work(attempt);
    if (attempt >= attempts || !options.shouldRetry(last)) return last;
    await sleep(options.delayMs ?? 900, options.signal);
  }
  return last as T;
}
