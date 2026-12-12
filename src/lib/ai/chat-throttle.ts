/**
 * Too-fast sending (SMALL-GAPS G15): at most one chat message every CHAT_SEND_INTERVAL_MS per user,
 * checked by POST /api/ai/chat before anything is stored or charged (429 TOO_FAST with
 * retryAfterMs; the dock waits instead of showing an error). In memory per server process, like the
 * API gate's rate limit (src/lib/api/gate.ts).
 */
export const CHAT_SEND_INTERVAL_MS = 3000;
/** Entries kept before old ones are swept. */
const SWEEP_AT = 5000;

const lastSend = new Map<string, number>();

/** 0 when the user may send now (the send is recorded), else how long to wait in ms. */
export function chatSendWait(userId: string, now = Date.now(), intervalMs = CHAT_SEND_INTERVAL_MS): number {
  const last = lastSend.get(userId);
  if (last !== undefined && now - last < intervalMs) return intervalMs - (now - last);
  lastSend.set(userId, now);
  if (lastSend.size > SWEEP_AT) {
    for (const [id, at] of lastSend) if (now - at >= intervalMs) lastSend.delete(id);
  }
  return 0;
}
