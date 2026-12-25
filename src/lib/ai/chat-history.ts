/**
 * [INPUT]: depends on chat protocol helpers, GenUI replay contracts, assistant action states and prompt-safety fencing
 * [OUTPUT]: exports buildWireHistory(), toolResultLine(), uiShownLine(), latestReplyWithBlocks(), historyActionIds() and wire message types
 * [POS]: stored conversation replay into provider wire messages; starts at USER boundaries, preserves the latest tool/approval exchange and always fences tool results/attachments
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Conversation history as the model sees it. A stored reply is replayed as what really happened:
 * each tool call of that turn (compact JSON, as the model wrote it) followed by its TOOL_RESULT —
 * ran, refused, failed or submitted for approval, with ids — and then the reply text. The model
 * therefore learns "call the tool, then report", never a bare sentence such as "I have submitted it
 * to the Approval Center" that it could copy without acting (F11/F14). Approval decisions and other
 * platform posts become a PLATFORM UPDATE note. A change prepared for review (confirmation card)
 * is replayed with the card's CURRENT state (the user may have confirmed, submitted, cancelled it
 * since, or it expired), so the model never re-offers a change that was already decided.
 * Provider reasoning is never replayed. The latest reply's GenUI blocks add ONE compact
 * "UI shown: b1 listing-cards (…)" line (spec.replay) — never their props: the numbers come from
 * the tools, and the model calls a tool again when it needs them.
 */
import type { ChatToolRecord } from "@/lib/ai/chat-engine";
import type { ActionState } from "@/lib/ai/assistants/types";
import { clip, compactToolCall } from "@/lib/ai/chat-protocol";
import { isProposedStep } from "@/lib/ai/chat-guards";
import { componentSpec } from "@/lib/genui/registry";
import { GENUI_LIMITS, type ReplyUiMeta, type UiBlock } from "@/lib/genui/types";
import { withoutBlockAnchors, type PriorBlock } from "@/lib/ai/chat-blocks";
import { parseObj } from "@/lib/core/format";
import { formatPromptDataBlocks, promptDataBlock } from "@/lib/ai/prompt-safety";

/** Current state of the cards in the history (Approval.status by approval id). */
export type ActionStates = Record<string, ActionState>;

export type WireMessage = { role: "user" | "assistant"; content: string };
export type StoredChatMessage = {
  role: "USER" | "ASSISTANT" | "SYSTEM";
  content: string;
  meta?: string | null;
  id?: string;
  /** the reply's GenUI blocks (loaded for the latest reply only, see latestReplyWithBlocks) */
  blocks?: PriorBlock[];
};

/** Stored messages considered (the route loads the latest 20). */
const HISTORY_MESSAGES = 10;
/** Replayed steps per stored reply (the latest ones). */
const STEPS_PER_REPLY = 4;
/** Rough character budget for the replayed history; the oldest messages go first (N7: every step of a turn re-sends it). */
const HISTORY_CHAR_BUDGET = 10_000;
/** TOOL_RESULT characters replayed per step: the latest reply keeps its ids for follow-ups, older replies only the gist. */
const LATEST_RESULT_CHARS = 1200;
const OLDER_RESULT_CHARS = 300;
/** Reply text characters replayed: the latest reply, older replies. */
const LATEST_REPLY_CHARS = 3000;
const OLDER_REPLY_CHARS = 800;

/** `actionResult`: posted by the action runner when a card was carried out (confirmed or approved), failed or denied. */
type StoredMeta = { tools?: ChatToolRecord[]; failed?: boolean; actionResult?: { approvalId?: string; state?: string } };
/** A user message sent from a block's prompt action or carrying validated file attachments. */
type UserMeta = { context?: { note?: string }; attachments?: { name?: unknown; text?: unknown }[] };
/** Longest replayed platform line of a prompt action. */
const CONTEXT_NOTE_CHARS = 200;
/** Longest replayed attachment text per stored file. */
const ATTACHMENT_REPLAY_CHARS = 8000;

/** Stored user attachments replay as fenced untrusted data, never as plain user instructions. */
function replayAttachments(meta: UserMeta | undefined): string {
  const rows = Array.isArray(meta?.attachments) ? meta.attachments : [];
  const blocks = rows.flatMap((row) => {
    const name = typeof row?.name === "string" ? row.name.trim() : "";
    const text = typeof row?.text === "string" ? row.text : "";
    if (!name || !text) return [];
    return [{ kind: "attachment" as const, label: `Attached file: ${name}`, content: text.slice(0, ATTACHMENT_REPLAY_CHARS) }];
  });
  return formatPromptDataBlocks(blocks);
}

const LATER_STATE: Partial<Record<ActionState, string>> = {
  PENDING: "the user SUBMITTED it; it is waiting for an administrator's approval (not done yet)",
  APPROVED: "it was CARRIED OUT",
  FAILED: "it was attempted but FAILED — nothing was changed",
  REJECTED: "an administrator DENIED it — nothing was changed",
  CANCELLED: "it was CANCELLED — nothing was changed",
  EXPIRED: "it EXPIRED unconfirmed — nothing was changed",
};

/** A prepared change: what the model was told, plus what became of the card since. */
function proposalLine(head: string, record: ChatToolRecord, now: ActionState | undefined): string {
  const next = record.action?.needsApproval ? "the user submits it and an administrator approves it" : "the user confirms it";
  const told = `${head} PREPARED FOR THE USER'S REVIEW (card ${record.approvalId ?? record.action?.approvalId}) — NOT done and NOT submitted; nothing changes until ${next}.`;
  const later = now && now !== "PROPOSED" ? LATER_STATE[now] : undefined;
  return later ? `${told} Since then: ${later}.` : told;
}

/**
 * The TOOL_RESULT line for one recorded step, as the model was told it (results of the latest reply
 * kept longer). `now` is the card's current state when the step prepared a change.
 */
export function toolResultLine(record: ChatToolRecord, resultChars = 1200, now?: ActionState): string {
  const head = `TOOL_RESULT for ${record.tool}:`;
  const line = (() => {
    if (isProposedStep(record)) return proposalLine(head, record, now);
    if (record.pending) {
      const later = now && now !== "PENDING" ? ` Since then: ${LATER_STATE[now] ?? now}.` : "";
      // NEW3: the card with Approve / Deny is right in the chat — no detour to the Approval Center, no ids in the answer
      return `${head} SUBMITTED FOR APPROVAL${record.approvalId ? ` (approval id ${record.approvalId} — internal, never show it)` : ""} — NOT done yet. It is shown in the chat as a card with Approve / Deny: the administrator approves or denies it right there in the card.${later}`;
    }
    if (record.forbidden) return `${head} REFUSED — ${clip(record.error ?? "", 400)}`;
    if (record.error) return `${head} ERROR — ${clip(record.error, 400)}`;
    const summary = clip(record.summary ?? (typeof record.output === "string" ? record.output : "done"), resultChars);
    return record.running ? `${head} STARTED IN THE BACKGROUND — ${summary}` : `${head} ${summary}`;
  })();
  return promptDataBlock("tool_result", record.tool, line);
}

/** How a decided card ended, from the runner's actionResult (else the step flags of older posts). */
function decisionOutcome(tool: ChatToolRecord, result: StoredMeta["actionResult"]): string {
  const state = result?.approvalId === tool.approvalId ? result?.state : undefined;
  if (state === "REJECTED" || tool.rejected) return "DENIED by an administrator — nothing was changed";
  if (state === "FAILED" || tool.failed) return `attempted but FAILED — nothing was changed${tool.error ? ` (${clip(tool.error, 200)})` : ""}`;
  return "CARRIED OUT";
}

/** A decided card or other platform post, worded as a note from the platform (not the user, not the assistant). */
function platformNote(content: string, tools: ChatToolRecord[], result: StoredMeta["actionResult"]): string {
  const decided = tools.filter((t) => t.approvalId && (t.approved || t.rejected || t.failed));
  const lines = decided.map((t) => `card ${t.approvalId} (${t.title}): ${decisionOutcome(t, result)}`);
  return `PLATFORM UPDATE (posted by the platform, not typed by the user): ${lines.length > 0 ? `${lines.join("; ")}. ` : ""}${clip(content, 600)}`;
}

/** One stored message → the wire messages that replay it. */
function replay(message: StoredChatMessage, latestReply: boolean, states: ActionStates): WireMessage[] {
  const content = message.content.trim();
  if (message.role === "USER") {
    const userMeta = parseObj<UserMeta>(message.meta, {});
    const note = userMeta.context?.note;
    const attachments = replayAttachments(userMeta);
    const parts = [clip(content, 4000)].filter(Boolean);
    if (typeof note === "string" && note) parts.push(clip(note, CONTEXT_NOTE_CHARS));
    if (attachments) parts.push(attachments);
    return parts.length > 0 ? [{ role: "user", content: parts.join("\n\n") }] : [];
  }
  const meta = parseObj<StoredMeta>(message.meta, {});
  if (meta.failed) return []; // an engine failure notice teaches nothing
  const tools = Array.isArray(meta.tools) ? meta.tools : [];
  const isDecision = Boolean(meta.actionResult) || (tools.length > 0 && tools.every((t) => t.approvalId && !t.pending && (t.approved || t.rejected || t.failed)));
  if (message.role === "SYSTEM" || isDecision) return content || tools.length > 0 ? [{ role: "user", content: platformNote(content, tools, meta.actionResult) }] : [];

  const steps = tools.filter((t) => t.tool);
  const shown = steps.slice(-STEPS_PER_REPLY);
  const wire: WireMessage[] = [];
  if (steps.length > shown.length) wire.push({ role: "user", content: `(${steps.length - shown.length} earlier step(s) of this reply omitted)` });
  for (const step of shown) {
    wire.push({ role: "assistant", content: compactToolCall(step.tool, step.input, step.thought) });
    wire.push({ role: "user", content: toolResultLine(step, latestReply ? LATEST_RESULT_CHARS : OLDER_RESULT_CHARS, step.approvalId ? states[step.approvalId] : undefined) });
  }
  const uiLine = latestReply ? uiShownLine(message.blocks ?? []) : "";
  if (uiLine) wire.push({ role: "user", content: uiLine });
  if (content) wire.push({ role: "assistant", content: clip(withoutBlockAnchors(content), latestReply ? LATEST_REPLY_CHARS : OLDER_REPLY_CHARS) });
  return wire;
}

/** Consecutive messages of one role joined (some providers require alternating roles); starts with the user. */
function normalise(messages: WireMessage[]): WireMessage[] {
  const merged: WireMessage[] = [];
  for (const message of messages) {
    const last = merged[merged.length - 1];
    if (last && last.role === message.role) last.content = `${last.content}\n\n${message.content}`;
    else merged.push({ ...message });
  }
  while (merged.length > 0 && merged[0].role !== "user") merged.shift();
  return merged;
}

/**
 * Wire messages for a turn: the replayed history (newest kept within the budget) followed by the
 * user's new message. `states`: the current state of the history's cards (see historyActionIds).
 */
export function buildWireHistory(history: StoredChatMessage[], userMessage: string, states: ActionStates = {}, tokenCap?: number): WireMessage[] {
  let recent = history.slice(-HISTORY_MESSAGES);
  // A replayed exchange starts at its USER message: never leave an orphaned tool result at the head.
  const firstUser = recent.findIndex((message) => message.role === "USER");
  if (firstUser > 0) recent = recent.slice(firstUser);
  const latestReplyIndex = recent.map((m) => m.role).lastIndexOf("ASSISTANT");
  const replayed = recent.map((message, index) => replay(message, index === latestReplyIndex, states));
  // drop the oldest stored messages until the replay fits the budget; keep the latest exchange intact
  const budget = tokenCap ? Math.min(HISTORY_CHAR_BUDGET, Math.max(1000, Math.floor(tokenCap * 4))) : HISTORY_CHAR_BUDGET;
  const lastUserId = recent.map((message) => message.role).lastIndexOf("USER");
  let start = 0;
  const size = (from: number) => replayed.slice(from).flat().reduce((sum, m) => sum + m.content.length, 0);
  while (start < replayed.length - 1 && size(start) > budget && start < lastUserId) {
    start++;
    while (start < lastUserId && recent[start]?.role !== "USER") start++;
  }
  return normalise([...replayed.slice(start).flat(), { role: "user", content: userMessage }]);
}

/** One block as the model's history names it: "b1 listing-cards (8 listings, KLCC)" (its fallback text when the spec cannot replay it). */
function blockReplay(block: UiBlock): string {
  const spec = componentSpec(block.component);
  let text = "";
  try {
    text = spec && spec.version === block.version ? spec.replay(block.props, block.state) : clip(block.fallback, 80);
  } catch {
    text = clip(block.fallback, 80);
  }
  text = clip(text.replace(/\s+/g, " "), GENUI_LIMITS.replayMaxChars);
  // the replay may already name the component ("market trend KLCC …" for market-trend)
  const plain = (value: string) => value.toLowerCase().replace(/[-_]/g, " ");
  if (plain(text).startsWith(plain(block.component))) return `${block.alias} ${text}`;
  return `${block.alias} ${block.component}${text ? ` (${text})` : ""}`;
}

/** "UI shown: b1 listing-cards (…); b2 market-trend (…)" — what the latest reply showed the user (GenUI §3.7); "" without blocks. */
export function uiShownLine(blocks: readonly UiBlock[]): string {
  if (blocks.length === 0) return "";
  return clip(`UI shown: ${[...blocks].sort((a, b) => a.seq - b.seq).map(blockReplay).join("; ")}`, GENUI_LIMITS.historyLineMaxChars);
}

/** The latest replayed reply when it has GenUI blocks (meta.ui): the route loads its blocks for the "UI shown" line. */
export function latestReplyWithBlocks(history: StoredChatMessage[]): StoredChatMessage | undefined {
  const latest = history.slice(-HISTORY_MESSAGES).findLast((message) => message.role === "ASSISTANT");
  const ui = parseObj<{ ui?: ReplyUiMeta }>(latest?.meta, {}).ui;
  return latest?.id && Array.isArray(ui?.blocks) && ui.blocks.length > 0 ? latest : undefined;
}

/** Approval ids of the cards in the replayed history (the route looks up their current state). */
export function historyActionIds(history: StoredChatMessage[]): string[] {
  const ids = history.slice(-HISTORY_MESSAGES).flatMap((message) => {
    const tools = parseObj<StoredMeta>(message.meta, {}).tools;
    return Array.isArray(tools) ? tools.filter((t) => t.action || t.pending).map((t) => t.approvalId ?? t.action?.approvalId ?? "") : [];
  });
  return [...new Set(ids.filter(Boolean))];
}