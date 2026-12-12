/**
 * One-off, idempotent backfill for the separate assistants (DESIGN F3) — run by the lead right after
 * `prisma db push` added the columns, BEFORE the per-assistant chat code goes live:
 *
 *   bun scripts/backfill-chat-assistants.ts            (DATABASE_URL picks the database, see src/lib/core/db.ts)
 *
 * 1. ChatSession.assistant from the owner's role (admins → ADMIN, approved agents → AGENT, everyone
 *    else → MEMBER) for the sessions that existed at the first run (the cutoff is kept in the AUDIT row
 *    of that run, so sessions created later by the new code are never re-assigned).
 * 2. ChatMessage usage columns (model, tokens, credits, cost) from the reply's meta.
 * 3. ChatSession totals recomputed from its messages (same sessions as step 1). ChatSession.model is
 *    left alone: it stores the user's own model choice, and nobody chose one before assistants existed.
 * 4. Approval.chatSessionId from payload.sessionId (AI_ACTION rows).
 * 5. AiUsageLog chatSessionId / userId from meta, and assistant from the session.
 *
 * Prints counts; a second run changes nothing.
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { toModelRef } from "@/lib/ai/providers";
import { homeAssistantFor } from "@/lib/ai/assistants/routing";
import type { ActorRole } from "@/lib/ai/assistants/types";

const BACKFILL_ACTION = "chat_assistants_backfill";
const CHAT_OPERATION = "chat:dock";

type Json = Record<string, unknown>;

const asObject = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});

function parseJson(raw: string | null): Json {
  if (!raw) return {};
  try {
    return asObject(JSON.parse(raw));
  } catch {
    return {};
  }
}

const numberOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const intOrNull = (value: unknown): number | null => (numberOrNull(value) === null ? null : Math.round(value as number));
const textOrNull = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

/** The cutoff of the first run (sessions created up to then belong to the backfill), or now on the first run. */
async function readCutoff(): Promise<{ cutoff: Date; firstRun: boolean }> {
  const earlier = await db.systemLog.findFirst({ where: { action: BACKFILL_ACTION }, orderBy: { createdAt: "asc" }, select: { meta: true } });
  const stored = textOrNull(parseJson(earlier?.meta ?? null).cutoff);
  return stored ? { cutoff: new Date(stored), firstRun: false } : { cutoff: new Date(), firstRun: true };
}

async function assignSessions(cutoff: Date): Promise<Record<string, number>> {
  const sessions = await db.chatSession.findMany({
    where: { createdAt: { lte: cutoff } },
    select: { id: true, assistant: true, user: { select: { role: true, agentStatus: true } } },
  });
  const counts: Record<string, number> = { ADMIN: 0, AGENT: 0, MEMBER: 0, changed: 0 };
  for (const session of sessions) {
    const assistant = homeAssistantFor({ role: session.user.role as ActorRole, agentStatus: session.user.agentStatus });
    counts[assistant] += 1;
    if (session.assistant === assistant) continue;
    await db.chatSession.update({ where: { id: session.id }, data: { assistant } });
    counts.changed += 1;
  }
  return counts;
}

/** Old replies stored only the model id; the provider comes from the chat usage ledger (else the selected provider). */
async function providerByModel(): Promise<{ byModel: Map<string, string>; selected: string | null }> {
  const rows = await db.aiUsageLog.findMany({ where: { operation: CHAT_OPERATION }, orderBy: { createdAt: "asc" }, select: { model: true, providerId: true } });
  const selected = await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } });
  return { byModel: new Map(rows.map((row) => [row.model, row.providerId])), selected: textOrNull(selected?.value) };
}

async function fillMessageUsage(): Promise<number> {
  const { byModel, selected } = await providerByModel();
  const replies = await db.chatMessage.findMany({ where: { role: "ASSISTANT", model: null }, select: { id: true, meta: true } });
  let filled = 0;
  for (const reply of replies) {
    const meta = parseJson(reply.meta);
    const usage = asObject(meta.usage);
    const modelId = textOrNull(usage.model) ?? textOrNull(meta.model);
    const provider = modelId ? (byModel.get(modelId) ?? selected) : null;
    const model = textOrNull(usage.modelRef) ?? (modelId && provider ? toModelRef(provider, modelId) : null);
    if (!model) continue; // failed replies and replies without usage stay empty ("—" in the dock)
    await db.chatMessage.update({
      where: { id: reply.id },
      data: {
        model,
        promptTokens: intOrNull(usage.promptTokens ?? meta.promptTokens),
        completionTokens: intOrNull(usage.completionTokens ?? meta.completionTokens),
        creditsSen: intOrNull(usage.creditsSen ?? meta.costSen),
        costUsd: numberOrNull(usage.costUsd ?? meta.costUsd),
      },
    });
    filled += 1;
  }
  return filled;
}

async function recomputeSessionTotals(cutoff: Date): Promise<number> {
  const sessions = await db.chatSession.findMany({
    where: { createdAt: { lte: cutoff } },
    select: {
      id: true, promptTokens: true, completionTokens: true, creditsSen: true, costUsd: true,
      messages: { where: { role: "ASSISTANT" }, orderBy: { createdAt: "asc" }, select: { promptTokens: true, completionTokens: true, creditsSen: true, costUsd: true } },
    },
  });
  let changed = 0;
  for (const session of sessions) {
    const totals = {
      promptTokens: session.messages.reduce((sum, m) => sum + (m.promptTokens ?? 0), 0),
      completionTokens: session.messages.reduce((sum, m) => sum + (m.completionTokens ?? 0), 0),
      creditsSen: session.messages.reduce((sum, m) => sum + (m.creditsSen ?? 0), 0),
      costUsd: Math.round(session.messages.reduce((sum, m) => sum + (m.costUsd ?? 0), 0) * 1_000_000) / 1_000_000,
    };
    const same = (Object.keys(totals) as (keyof typeof totals)[]).every((field) => session[field] === totals[field]);
    if (same) continue;
    await db.chatSession.update({ where: { id: session.id }, data: totals });
    changed += 1;
  }
  return changed;
}

async function linkApprovals(): Promise<number> {
  const approvals = await db.approval.findMany({ where: { type: "AI_ACTION", chatSessionId: null }, select: { id: true, payload: true } });
  let linked = 0;
  for (const approval of approvals) {
    const sessionId = textOrNull(parseJson(approval.payload).sessionId);
    if (!sessionId) continue;
    await db.approval.update({ where: { id: approval.id }, data: { chatSessionId: sessionId } });
    linked += 1;
  }
  return linked;
}

async function linkUsageLogs(): Promise<number> {
  const rows = await db.aiUsageLog.findMany({
    where: { operation: CHAT_OPERATION, OR: [{ chatSessionId: null }, { userId: null }, { assistant: null }] },
    select: { id: true, meta: true, chatSessionId: true, userId: true, assistant: true },
  });
  const sessionIds = [...new Set(rows.map((row) => row.chatSessionId ?? textOrNull(parseJson(row.meta).chatSessionId)).filter((id): id is string => !!id))];
  const sessions = await db.chatSession.findMany({ where: { id: { in: sessionIds } }, select: { id: true, assistant: true, userId: true } });
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  let linked = 0;
  for (const row of rows) {
    const meta = parseJson(row.meta);
    const chatSessionId = row.chatSessionId ?? textOrNull(meta.chatSessionId);
    const session = chatSessionId ? sessionById.get(chatSessionId) : undefined;
    const data = {
      chatSessionId,
      userId: row.userId ?? textOrNull(meta.userId) ?? session?.userId ?? null,
      assistant: row.assistant ?? session?.assistant ?? null,
    };
    if (data.chatSessionId === row.chatSessionId && data.userId === row.userId && data.assistant === row.assistant) continue;
    await db.aiUsageLog.update({ where: { id: row.id }, data });
    linked += 1;
  }
  return linked;
}

async function backfillChatAssistants() {
  const { cutoff, firstRun } = await readCutoff();
  const sessions = await assignSessions(cutoff);
  const messagesFilled = await fillMessageUsage();
  const sessionTotalsChanged = await recomputeSessionTotals(cutoff);
  const approvalsLinked = await linkApprovals();
  const usageLogsLinked = await linkUsageLogs();
  const report = { cutoff: cutoff.toISOString(), firstRun, sessions, messagesFilled, sessionTotalsChanged, approvalsLinked, usageLogsLinked };
  await auditLog({ source: "admin", action: BACKFILL_ACTION, message: `Chat assistants backfill${firstRun ? "" : " (re-run)"}`, meta: report });
  return report;
}

backfillChatAssistants()
  .then((report) => console.log(JSON.stringify(report, null, 2)))
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
