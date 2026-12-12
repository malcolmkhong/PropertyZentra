/**
 * Messages the platform posts into a chat outside a turn — the result of an approved / confirmed /
 * denied card (action-runner.ts) and the outcome of a background copilot or workflow run. They are
 * counted in the session's messageCount and move its lastMessageAt like any reply (F22).
 *
 * GenUI (GENUI-DESIGN.md §3.6): the result post of a carried-out card shows the tool's result through
 * the registry like a normal step of a turn (resolveView + present: the tool's default component,
 * e.g. file-download for logs_export, data-table for a table) — one block on the post (meta.ui). A
 * card that STARTED a background run (agent_run / workflow_run, tool entry `running` with
 * run_progress output) gets the run's progress block, owned by the run, so the run's writer moves it
 * Running → Done like the block a turn stores when the run starts without a card.
 */
import { db } from "@/lib/core/db";
import { newBlockId, present, resolveView } from "@/lib/genui/present";
import { saveTurnBlocks, type TurnBlockDraft } from "@/lib/genui/store";
import type { BlockStatus, UiBlock } from "@/lib/genui/types";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ActorRole } from "@/lib/ai/tools/executors";
import { runBlockStatus, runProgressSpec, type RunProgressProps } from "@/components/genui/blocks/run-progress/spec";

const LANGUAGES: readonly ChatLanguage[] = ["en", "zh", "ms"];

type PostedTool = { tool?: unknown; input?: unknown; output?: unknown; running?: unknown; summary?: unknown; table?: unknown; images?: unknown; link?: unknown; approved?: unknown; failed?: unknown };

/** How a post's result is presented: the actor role of the request and the secrets to mask (a new key is never shown in a block). */
export type PostPresentation = { role: ActorRole; secrets?: string[] };

/**
 * The block of a post whose tool entry was carried out (approved / confirmed, not failed) or started
 * a background run; null when nothing can show the result (a plain text result, a secret result).
 */
export function resultBlockOfPost(meta: Record<string, unknown>, language: ChatLanguage, presentation: PostPresentation): TurnBlockDraft | null {
  const tools = Array.isArray(meta.tools) ? (meta.tools as PostedTool[]) : [];
  for (const entry of tools) {
    if (typeof entry.tool !== "string" || entry.failed === true || (entry.approved !== true && entry.running !== true)) continue;
    const args = entry.input && typeof entry.input === "object" ? (entry.input as Record<string, unknown>) : {};
    const result = {
      summary: typeof entry.summary === "string" ? entry.summary : "",
      data: entry.output,
      table: entry.table as { columns: string[]; rows: (string | number)[][] } | undefined,
      images: entry.images as { url: string; alt: string }[] | undefined,
      link: typeof entry.link === "string" ? entry.link : undefined,
      running: entry.running === true,
    };
    const { role } = presentation;
    const shown = present({ tool: entry.tool, args, outcome: "EXECUTED", role, language, result }, resolveView(entry.tool, role, undefined), presentation.secrets ?? []);
    if (!shown) continue;
    const runRef = entry.running === true ? (entry.output as { runRef?: unknown } | null | undefined)?.runRef : undefined;
    const owner: UiBlock["owner"] = typeof runRef === "string" && runRef ? { kind: "run", ref: runRef } : { kind: "turn", step: 0 };
    const status: BlockStatus = shown.spec.id === runProgressSpec.id && owner.kind === "run" ? runBlockStatus(shown.props as RunProgressProps) : shown.status;
    return {
      id: newBlockId(),
      alias: "b1",
      component: shown.spec.id,
      version: shown.spec.version,
      rev: 1,
      seq: 0,
      status,
      owner,
      props: shown.props,
      fallback: shown.fallback,
      source: { tool: entry.tool, step: 0, args },
    };
  }
  return null;
}

/** The chat's language as its latest reply was written (posts have no turn of their own). */
async function chatLanguage(sessionId: string): Promise<ChatLanguage> {
  const last = await db.chatMessage.findFirst({ where: { sessionId, role: "ASSISTANT" }, orderBy: { createdAt: "desc" }, select: { meta: true } }).catch(() => null);
  try {
    const language = (JSON.parse(last?.meta ?? "{}") as { language?: unknown }).language;
    return LANGUAGES.find((code) => code === language) ?? "en";
  } catch {
    return "en";
  }
}

/** Post an assistant-side message; a deleted chat is ignored (the notification still goes out). With `presentation`, a carried-out result gets its block. */
export async function postToChat(sessionId: string | null | undefined, content: string, meta: Record<string, unknown>, presentation?: PostPresentation): Promise<void> {
  if (!sessionId) return;
  const tools = Array.isArray(meta.tools) ? (meta.tools as PostedTool[]) : [];
  const presentable = presentation && tools.some((entry) => entry.approved === true || entry.running === true);
  const block = presentable ? resultBlockOfPost(meta, await chatLanguage(sessionId), presentation) : null;
  const stored = block ? { ...meta, ui: { v: 1, blocks: [block.id] } } : meta;
  let messageId: string;
  try {
    const [message] = await db.$transaction([
      db.chatMessage.create({ data: { sessionId, role: "ASSISTANT", content, meta: JSON.stringify(stored) }, select: { id: true } }),
      db.chatSession.update({ where: { id: sessionId }, data: { messageCount: { increment: 1 }, lastMessageAt: new Date() } }),
    ]);
    messageId = message.id;
  } catch {
    return; // the chat session was deleted meanwhile
  }
  if (block) {
    // a failed block save never fails the post: the message still says what happened
    await saveTurnBlocks({ sessionId, messageId, turnId: messageId, blocks: [block] }).catch((e: unknown) => console.error("result post block", e));
  }
}
