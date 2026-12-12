/**
 * AI incidents (SMALL-GAPS G14): when the AI provider fails a chat turn — down or timing out, out of
 * credit, key rejected, rate-limited, not set up — the user gets a friendly line (chat-replies.ts)
 * and administrators an incident. Only real outages count (classifyAiFailure); an empty completion,
 * a too-long context, an HTTP 400 or an unknown error fails that one message without an incident
 * (chat-turn.ts logs it as a normal ERROR):
 *
 *   recordAiFailure   opens the incident on the first failure (SystemLog ERROR "ai_incident_open" +
 *                     ONE "AI_INCIDENT" notification per active admin) and afterwards only counts the
 *                     affected users and keeps the latest provider text
 *   resolveAiIncident the next successful AI reply closes it (SystemLog "ai_incident_resolved" +
 *                     a SYSTEM notification "AI assistant is working again")
 *   currentAiIncident the open incident for the admin banner (GET /api/admin/ai-incident)
 *
 * Stored in the Setting row "aiIncident" (JSON; no schema change). Writes are serialised in this
 * process, so concurrent failures open one incident and send one notification. Never throws.
 */
import { db } from "@/lib/core/db";

export type AiFailureCause = "provider_down" | "out_of_credit" | "key_rejected" | "rate_limited" | "budget_reached" | "not_set_up";

/** The incident as the admin banner shows it. */
export type AiIncident = { id: string; cause: AiFailureCause; startedAt: string; affectedUsers: number; lastError?: string };

type StoredIncident = AiIncident & { userIds: string[]; failures: number; lastAt: string };

/** Setting row of the open incident (blocked from the generic settings path). */
export const AI_INCIDENT_SETTING_KEY = "aiIncident";
const SETTING_KEY = AI_INCIDENT_SETTING_KEY;
/** Users remembered per incident (the count stays exact up to this many). */
const MAX_USERS = 1000;
const LAST_ERROR_CHARS = 200;
const LOGS_LINK = "/admin/logs";

export const AI_FAILURE_LABELS: Record<AiFailureCause, string> = {
  provider_down: "provider down or not responding",
  out_of_credit: "provider account out of credit",
  key_rejected: "API key rejected",
  rate_limited: "provider rate limit reached",
  budget_reached: "AI budget reached",
  not_set_up: "AI provider not set up",
};

/** Provider not reachable or not answering: timeouts, refused/reset connections, HTTP 5xx (adapters/shared.ts, openai-stream.ts). */
const PROVIDER_DOWN = /HTTP 5\d\d\b|timed? ?out|timeout|ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|connection (?:refused|reset)|fetch failed|could not reach|socket hang up|network error|reply was cut off|service unavailable|bad gateway|overloaded/i;

/**
 * The cause of a failed AI call from the provider's error text (adapters: "… request failed (HTTP 401): …"),
 * or null when it is not a real outage (empty completion, context too long, HTTP 400 bad request, anything
 * unknown): those fail the one message but never open or count toward an incident.
 */
export function classifyAiFailure(detail: string, notSetUp = false): AiFailureCause | null {
  if (notSetUp) return "not_set_up";
  if (/HTTP 40[13]\b|invalid[_ ]api[_ ]key|incorrect api key|unauthori[sz]ed|authentication|forbidden/i.test(detail)) return "key_rejected";
  if (/HTTP 402\b|insufficient[_ ](?:balance|quota|credit|funds)|exceeded your current quota|billing|credit balance|payment required|out of credit/i.test(detail)) return "out_of_credit";
  if (/HTTP 429\b|rate[ _-]?limit|too many requests/i.test(detail)) return "rate_limited";
  if (/HTTP 4\d\d\b|empty completion|context[ _-]?(?:length|window)|too long|maximum context|max(?:imum)?[ _-]tokens|bad request/i.test(detail)) return null;
  return PROVIDER_DOWN.test(detail) ? "provider_down" : null;
}

function parse(value: string | undefined | null): StoredIncident | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as StoredIncident;
    return parsed && typeof parsed.id === "string" && typeof parsed.startedAt === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/** Known state of this process (null = not read yet): a successful reply needs no read while nothing is open. */
let openKnown: boolean | null = null;
let queue: Promise<unknown> = Promise.resolve();
/** Runs incident writes one after the other in this process. */
function serial<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

async function readIncident(): Promise<StoredIncident | null> {
  const row = await db.setting.findUnique({ where: { key: SETTING_KEY }, select: { value: true } });
  const incident = parse(row?.value);
  openKnown = incident !== null;
  return incident;
}

async function writeIncident(incident: StoredIncident | null): Promise<void> {
  const value = incident ? JSON.stringify(incident) : "";
  await db.setting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value, group: "system", label: "Open AI incident (automatic)" }, update: { value } });
  openKnown = incident !== null;
}

async function notifyAdmins(type: "AI_INCIDENT" | "SYSTEM", title: string, body: string): Promise<void> {
  const admins = await db.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  if (admins.length === 0) return;
  await db.notification.createMany({ data: admins.map((admin) => ({ userId: admin.id, type, title: title.slice(0, 180), body: body.slice(0, 500), link: LOGS_LINK })) });
}

const toPublic = (incident: StoredIncident): AiIncident => ({
  id: incident.id,
  cause: incident.cause,
  startedAt: incident.startedAt,
  affectedUsers: incident.affectedUsers,
  ...(incident.lastError ? { lastError: incident.lastError } : {}),
});

/** The open incident, or null. */
export async function currentAiIncident(): Promise<AiIncident | null> {
  try {
    const incident = await readIncident();
    return incident ? toPublic(incident) : null;
  } catch {
    return null;
  }
}

/** A chat turn failed at the provider: open the incident (once) or count this user in it. */
export function recordAiFailure(input: { cause: AiFailureCause; userId: string; detail: string; now?: Date }): Promise<void> {
  return serial(async () => {
    const now = (input.now ?? new Date()).toISOString();
    const lastError = input.detail.replace(/\s+/g, " ").trim().slice(0, LAST_ERROR_CHARS);
    const open = await readIncident();
    if (open) {
      const userIds = open.userIds.includes(input.userId) || open.userIds.length >= MAX_USERS ? open.userIds : [...open.userIds, input.userId];
      await writeIncident({ ...open, cause: input.cause, userIds, affectedUsers: Math.max(open.affectedUsers, userIds.length), failures: open.failures + 1, lastAt: now, lastError });
      return;
    }
    const incident: StoredIncident = { id: `aii_${Date.now().toString(36)}`, cause: input.cause, startedAt: now, affectedUsers: 1, userIds: [input.userId], failures: 1, lastAt: now, lastError };
    await writeIncident(incident);
    const label = AI_FAILURE_LABELS[input.cause];
    await db.systemLog.create({ data: { level: "ERROR", source: "ai", action: "ai_incident_open", message: `AI incident opened: ${label}. ${lastError}`.slice(0, 500), meta: JSON.stringify({ id: incident.id, cause: input.cause }) } });
    await notifyAdmins("AI_INCIDENT", `AI assistant down: ${label}`, `Since ${now}. Users get "taking a short break" and their messages are not counted. Check the provider in Settings → AI provider and the logs.`);
  }).catch((e: unknown) => console.error("recordAiFailure", e));
}

/** An AI reply succeeded: close the open incident (cheap when none is open). */
export function resolveAiIncident(now = new Date()): Promise<void> {
  if (openKnown === false) return Promise.resolve();
  return serial(async () => {
    const open = await readIncident();
    if (!open) return;
    await writeIncident(null);
    const minutes = Math.max(1, Math.round((now.getTime() - Date.parse(open.startedAt)) / 60_000));
    const summary = `AI assistant is working again after ${minutes} min (${AI_FAILURE_LABELS[open.cause]}; ${open.affectedUsers} user(s) affected, ${open.failures} failed message(s)).`;
    await db.systemLog.create({ data: { level: "INFO", source: "ai", action: "ai_incident_resolved", message: summary, meta: JSON.stringify({ id: open.id, cause: open.cause, affectedUsers: open.affectedUsers, failures: open.failures, startedAt: open.startedAt }) } });
    await notifyAdmins("SYSTEM", "AI assistant is working again", summary);
  }).catch((e: unknown) => console.error("resolveAiIncident", e));
}
