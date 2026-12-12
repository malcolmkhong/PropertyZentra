/**
 * New-match queue (review issue 2): publishing / approving a listing only RECORDS that it became
 * ACTIVE; the 60-second scheduler tick (src/lib/automation/scheduler.ts) drains the queue and runs
 * the new-match notifications (services/search-matches.ts). Publishing never waits for matching.
 *
 * Durable without a schema change: one Setting row NEW_MATCH_QUEUE_KEY holding
 *   { pending: [{ id, at }], claim: { token, at, ids } | null }
 * Every write is a compare-and-set on the row's previous value, so two processes never lose an
 * entry or take the same batch: a tick CLAIMS the pending ids (moves them into `claim`), notifies,
 * then releases its own claim. A claim left by a crashed process is taken over after
 * CLAIM_STALE_MS; a repeat on the same Malaysia day is folded into the same notification anyway.
 */
import { randomUUID } from "crypto";
import { db } from "@/lib/core/db";
import { notifyNewMatches } from "./search-matches";

export const NEW_MATCH_QUEUE_KEY = "newMatchQueue";
const CLAIM_STALE_MS = 10 * 60_000;
const MAX_PENDING = 500;
const CAS_TRIES = 8;

type QueueState = { pending: { id: string; at: string }[]; claim: { token: string; at: string; ids: string[] } | null };

function parse(raw: string | null): QueueState {
  try {
    const value = JSON.parse(raw ?? "{}") as Partial<QueueState>;
    return { pending: Array.isArray(value.pending) ? value.pending.filter((p) => p && typeof p.id === "string") : [], claim: value.claim && Array.isArray(value.claim.ids) ? value.claim : null };
  } catch {
    return { pending: [], claim: null };
  }
}

/** Compare-and-set: writes `next` only if the row still holds `raw` (null = no row yet). */
async function writeIf(raw: string | null, next: QueueState): Promise<boolean> {
  const value = JSON.stringify(next);
  if (raw === null) {
    try {
      await db.setting.create({ data: { key: NEW_MATCH_QUEUE_KEY, value, group: "system", label: "Listings waiting for new-match notifications" } });
      return true;
    } catch {
      return false; // another process created it first — read again
    }
  }
  const { count } = await db.setting.updateMany({ where: { key: NEW_MATCH_QUEUE_KEY, value: raw }, data: { value } });
  return count === 1;
}

/** Apply `change` to the queue atomically; `change` returns null to leave it as it is. */
async function update(change: (state: QueueState) => QueueState | null): Promise<QueueState | null> {
  for (let attempt = 0; attempt < CAS_TRIES; attempt++) {
    const row = await db.setting.findUnique({ where: { key: NEW_MATCH_QUEUE_KEY }, select: { value: true } });
    const raw = row?.value ?? null;
    const next = change(parse(raw));
    if (!next) return null;
    if (await writeIf(raw, next)) return next;
  }
  throw new Error("The new-match queue is busy — try again on the next tick");
}

async function logError(message: string): Promise<void> {
  await db.systemLog.create({ data: { level: "ERROR", source: "scheduler", action: "new_match_queue", message: message.slice(0, 500) } }).catch(() => {});
}

/** Record listings that just became ACTIVE (publish / approve). Fast, never throws. */
export async function queueNewMatches(propertyIds: string[]): Promise<void> {
  const ids = [...new Set(propertyIds)].filter(Boolean);
  if (ids.length === 0) return;
  try {
    const at = new Date().toISOString();
    await update((state) => {
      const known = new Set(state.pending.map((p) => p.id));
      const added = ids.filter((id) => !known.has(id)).map((id) => ({ id, at }));
      return added.length ? { ...state, pending: [...state.pending, ...added].slice(-MAX_PENDING) } : null;
    });
  } catch (e) {
    await logError(`Could not queue new-match notifications for ${ids.join(", ")}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Scheduler tick: claim the waiting listings, notify the watchers, release the claim.
 * Returns null when there was nothing to do (or another process holds a fresh claim).
 */
export async function drainNewMatchQueue(now = new Date()): Promise<{ ids: string[]; notified: number; updated: number } | null> {
  const token = randomUUID();
  const claimed = await update((state) => {
    const fresh = state.claim && now.getTime() - new Date(state.claim.at).getTime() < CLAIM_STALE_MS;
    if (fresh) return null;
    const ids = [...new Set([...(state.claim?.ids ?? []), ...state.pending.map((p) => p.id)])];
    return ids.length ? { pending: [], claim: { token, at: now.toISOString(), ids } } : null;
  });
  if (!claimed?.claim) return null;
  const ids = claimed.claim.ids;
  const outcome = await notifyNewMatches(ids);
  await update((state) => (state.claim?.token === token ? { ...state, claim: null } : null)).catch((e) => logError(`Could not release the new-match claim: ${e instanceof Error ? e.message : String(e)}`));
  return { ids, ...outcome };
}
