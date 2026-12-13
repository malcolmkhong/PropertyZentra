/**
 * [INPUT]: depends on Prisma `db` from @/lib/core/db; reads ChatMessage and AiChatSummary rows
 * [OUTPUT]: exports the ChatSummary payload type, loadChatSummary / ensureChatSummary services, and the extraction helpers
 * [POS]: server-only summary feature for one chat session; stores deterministic rolling digests in AiChatSummary
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";

/**
 * Chat summaries are extracted locally from recent messages. No provider call and no new AI key:
 * the same message text the user already sees is condensed into a rolling digest. A second,
 * bounded list keeps the explicit context the user gave ("remember that …", "my budget is …").
 */

/** Number of trailing messages one digest reads. */
export const SUMMARY_WINDOW = 20;
/** Saved digests kept per session; older rows are pruned on each write. */
export const SUMMARY_HISTORY = 5;
/** Longest summary text we store. */
const MAX_SUMMARY_CHARS = 900;
/** Longest context fact we show. */
const MAX_FACT_CHARS = 160;
/** Bound on text taken from each message (a long paste must not grow the digest). */
const MAX_MESSAGE_CHARS = 400;
/** Longest carried-over part of the digest (the gist of the earlier conversation). */
const MAX_CARRIED_CHARS = 360;

export type ChatSummary = {
  /** id of the AiChatSummary row, or null when no digest exists yet */
  id: string | null;
  /** plain-language digest of the conversation */
  summary: string;
  /** explicit context the user gave, oldest first, taken from the same messages */
  facts: string[];
  /** message ids covered by this digest */
  fromMessageId: string | null;
  toMessageId: string | null;
  /** the session's current message count */
  messageCount: number;
};

type MessageRow = {
  id: string;
  role: string;
  content: string;
  createdAt: Date;
};

const EMPTY_SUMMARY: ChatSummary = {
  id: null,
  summary: "",
  facts: [],
  fromMessageId: null,
  toMessageId: null,
  messageCount: 0,
};

/** Collapse whitespace so one message cannot inject line breaks into the digest. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The patterns that mark a context fact in a user message. "remember that …" is the first one. */
const FACT_PATTERNS: RegExp[] = [
  /(?:please\s+)?remember\s+that\s+(.{3,})/i,
  /my\s+(?:budget|price\s*range|target|limit)\s+is\s+(.{3,})/i,
  /i\s+(?:prefer|want|need|am\s+looking\s+for|search\s+for)\s+(.{3,})/i,
  /i\s*(?:'m|\s+am)\s+(?:based\s+in|living\s+in|working\s+in)\s+(.{3,})/i,
  /call\s+me\s+(.{2,})/i,
];

/** The context a user spelled out; nothing is asserted on their behalf. */
export function contextFact(message: string): string | null {
  for (const pattern of FACT_PATTERNS) {
    const match = pattern.exec(message);
    if (!match) continue;
    const value = oneLine(match[1]).replace(/[.!?]+$/, "").slice(0, MAX_FACT_CHARS).trim();
    if (value.length >= 3) return value;
  }
  return null;
}

/** Facts come from the user's own messages only: the assistant's words are never facts. */
export function factsOf(messages: readonly MessageRow[]): string[] {
  const facts: string[] = [];
  for (const message of messages) {
    if (message.role !== "USER") continue;
    const fact = contextFact(oneLine(message.content));
    if (fact && !facts.includes(fact)) facts.push(fact);
  }
  return facts;
}

/**
 * The newest messages of a session, oldest first. Prisma's `take` counts from the start of the
 * order, so the newest page is taken first and turned around afterwards.
 */
async function newestMessages(sessionId: string, limit: number): Promise<MessageRow[]> {
  const rows = await db.chatMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, role: true, content: true, createdAt: true },
  });
  return rows.reverse();
}

/**
 * The messages between two message ids, oldest first. The window of a saved digest may already
 * have rolled past the newest page, so the range is read by the two boundary messages.
 */
async function messagesBetween(sessionId: string, fromId: string, toId: string): Promise<MessageRow[]> {
  const bounds = await db.chatMessage.findMany({
    where: { sessionId, id: { in: [fromId, toId] } },
    select: { id: true, createdAt: true },
  });
  const from = bounds.find((bound) => bound.id === fromId);
  const to = bounds.find((bound) => bound.id === toId);
  if (!from || !to) return [];
  const rows = await db.chatMessage.findMany({
    where: { sessionId, createdAt: { gte: from.createdAt, lte: to.createdAt } },
    orderBy: { createdAt: "asc" },
    take: SUMMARY_WINDOW,
    select: { id: true, role: true, content: true, createdAt: true },
  });
  return rows;
}

/** A short label for a user turn: its first clause, kept readable in a compact panel. */
function userLine(content: string): string {
  const line = oneLine(content).slice(0, MAX_MESSAGE_CHARS);
  const clause = line.split(/[.!?]/)[0].trim();
  return (clause || line).slice(0, MAX_FACT_CHARS);
}

/** Assistant answers are reduced to their first sentence; tool chatter adds nothing to a digest. */
function assistantLine(content: string): string {
  const line = oneLine(content).slice(0, MAX_MESSAGE_CHARS);
  return line.split(/[.!?]/)[0].trim().slice(0, MAX_FACT_CHARS);
}

/**
 * Deterministic extraction: same messages in, same digest out. No model, no randomness.
 * `carried` is the previous digest; its lines stay in the digest so the rolling window never
 * drops the gist of the earlier conversation.
 */
export function buildSummary(messages: readonly MessageRow[], carried = ""): { summary: string; facts: string[] } {
  const facts = factsOf(messages);
  const fresh: string[] = [];

  for (const message of messages) {
    if (message.role !== "USER" && message.role !== "ASSISTANT") continue;
    const content = oneLine(message.content);
    if (!content) continue;
    const line = message.role === "USER" ? userLine(content) : assistantLine(content);
    if (!line) continue;
    const bullet = `- ${message.role === "USER" ? "You" : "Assistant"}: ${line}`;
    if (!fresh.includes(bullet)) fresh.push(bullet);
  }

  // The carried lines first, then the current window: the digest reads like the conversation.
  const carriedLines = carried.split("\n").map((line) => line.trim()).filter((line) => line.startsWith("- "));
  const kept = carriedLines.filter((line) => !fresh.includes(line));

  // The carried part gets its own budget; the window keeps the rest.
  const older: string[] = [];
  let olderChars = 0;
  for (const line of kept) {
    if (olderChars + line.length > MAX_CARRIED_CHARS) break;
    older.push(line);
    olderChars += line.length + 1;
  }

  // When the whole digest must shrink, the oldest lines go first.
  const lines = [...older, ...fresh];
  while (lines.length > 0 && lines.join("\n").length > MAX_SUMMARY_CHARS) lines.shift();

  const summary = lines.join("\n");
  return { summary, facts };
}

/** Read the saved digest without writing. No row yet: an empty payload (the UI stays quiet). */
export async function loadChatSummary(sessionId: string): Promise<ChatSummary> {
  const session = await db.chatSession.findUnique({
    where: { id: sessionId },
    select: { messageCount: true },
  });
  const messageCount = session?.messageCount ?? 0;
  const rows = await db.aiChatSummary.findMany({
    where: { chatSessionId: sessionId, status: "active" },
    orderBy: { createdAt: "desc" },
    take: 1,
  });
  if (rows.length === 0) return { ...EMPTY_SUMMARY, messageCount };
  const row = rows[0];
  // Facts are read from the messages the digest covers, so panel and digest stay consistent.
  const covered = row.fromMessageId && row.toMessageId
    ? await messagesBetween(sessionId, row.fromMessageId, row.toMessageId)
    : [];
  return {
    id: row.id,
    summary: row.summary,
    facts: factsOf(covered),
    fromMessageId: row.fromMessageId,
    toMessageId: row.toMessageId,
    messageCount,
  };
}

/**
 * Build (or refresh) the rolling digest of one session. Reads the last SUMMARY_WINDOW messages
 * and merges them into the previous digest, so the window rolls without losing the earlier gist.
 * Repeated calls at the same message boundary are idempotent (one row per boundary).
 */
export async function ensureChatSummary(sessionId: string): Promise<ChatSummary | null> {
  const messages = await newestMessages(sessionId, SUMMARY_WINDOW);
  if (messages.length === 0) return null;

  const session = await db.chatSession.findUnique({
    where: { id: sessionId },
    select: { messageCount: true },
  });
  const messageCount = session?.messageCount ?? messages.length;

  const previous = await db.aiChatSummary.findFirst({
    where: { chatSessionId: sessionId, status: "active" },
    orderBy: { createdAt: "desc" },
    select: { id: true, summary: true },
  });
  const { summary, facts } = buildSummary(messages, previous?.summary ?? "");
  if (!summary) return null;

  const fromMessageId = messages[0].id;
  const toMessageId = messages[messages.length - 1].id;
  // @@unique([chatSessionId, toMessageId]): one row per message boundary, repeated POSTs are safe.
  const row = await db.aiChatSummary.upsert({
    where: { chatSessionId_toMessageId: { chatSessionId: sessionId, toMessageId } },
    create: { chatSessionId: sessionId, fromMessageId, toMessageId, summary, tokenEstimate: Math.ceil(summary.length / 4) },
    update: { fromMessageId, summary, tokenEstimate: Math.ceil(summary.length / 4), status: "active" },
  });

  // Keep only the newest SUMMARY_HISTORY digests for this session.
  const kept = await db.aiChatSummary.findMany({
    where: { chatSessionId: sessionId, id: { not: row.id } },
    orderBy: { createdAt: "desc" },
    take: SUMMARY_HISTORY - 1,
    select: { id: true },
  });
  await db.aiChatSummary.deleteMany({
    where: { chatSessionId: sessionId, id: { notIn: [row.id, ...kept.map((item) => item.id)] } },
  });

  return { id: row.id, summary, facts, fromMessageId, toMessageId, messageCount };
}
