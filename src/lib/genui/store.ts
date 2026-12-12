/**
 * GenUI block store (GENUI-DESIGN.md §3.6, §3.7) — server only: ChatBlock rows (prisma/schema.prisma).
 *
 * - A turn's finished blocks are saved once with the stored reply (`saveTurnBlocks`); blocks still
 *   loading, cancelled by Stop or failed are never stored.
 * - Single owner writes props: a run (agent_run / workflow_run) only the blocks it owns, an approval
 *   only its card block, the user only `state`. The owner condition is part of every update's
 *   `where`, together with the rev the writer last saw (optimistic concurrency, as the approval
 *   moves in assistants/actions.ts). A conflict re-applies a commutative change (a state merge, a
 *   run's update) once on the current rev; anything else answers `conflict` with the current block.
 * - Rows are deleted with their session or their reply (cascade), so "Clear history" removes them.
 */
import type { ChatBlock, Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import {
  GENUI_LIMITS,
  blockAlias,
  parseBlockStatus,
  storedBlockStatus,
  type BlockOwner,
  type BlockSource,
  type BlockStatus,
  type BlockWriter,
  type ReplyUiMeta,
  type StoredBlock,
  type StoredOwnerKind,
  type UiBlock,
} from "@/lib/genui/types";
import { jsonBytes, newBlockId, replyUiMeta } from "@/lib/genui/present";

/** Statuses a block is never stored with (a skeleton, a Stop, a refused or failed tool step). */
const UNSTORED_STATUSES: readonly BlockStatus[] = ["loading", "cancelled", "error"];

const OWNER_KIND: Record<BlockOwner["kind"], StoredOwnerKind> = { turn: "TURN", run: "RUN", action: "ACTION" };

/** A block of a finished turn, as the engine's block builder hands it over. */
export type TurnBlockDraft = UiBlock & { source: BlockSource | null };

/**
 * A change by one writer. `state` is merged into the stored state (shallow); the user may change
 * only `state`. `source` / `version` change with the props of a rerun (new args, current schema).
 */
export type BlockChange = { props?: unknown; status?: BlockStatus; fallback?: string; state?: Record<string, unknown>; source?: BlockSource; version?: number };

/** A change, or one computed from the current row (re-computed on the conflict re-apply; null = leave the block). */
export type BlockChangeInput = BlockChange | ((current: StoredBlock) => BlockChange | null);

export type BlockUpdateResult =
  | { ok: true; block: StoredBlock }
  | { ok: false; reason: "not_found" | "forbidden" | "conflict" | "too_large" | "skipped"; block?: StoredBlock };

function parseJson<T>(text: string | null): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function ownerOf(row: ChatBlock, source: BlockSource | null): BlockOwner {
  if (row.ownerKind === "RUN") return { kind: "run", ref: row.ownerRef ?? "" };
  if (row.ownerKind === "ACTION") return { kind: "action", ref: row.ownerRef ?? "" };
  return { kind: "turn", step: source?.step ?? 0 };
}

/** A ChatBlock row with its JSON columns parsed. */
export function blockFromRow(row: ChatBlock): StoredBlock {
  const source = parseJson<BlockSource>(row.source);
  return {
    id: row.id,
    alias: row.alias,
    component: row.component,
    version: row.version,
    rev: row.rev,
    seq: row.seq,
    status: parseBlockStatus(row.status),
    owner: ownerOf(row, source),
    props: parseJson<unknown>(row.props) ?? {},
    state: parseJson<unknown>(row.state),
    fallback: row.fallback,
    supersedes: row.supersedes,
    sessionId: row.sessionId,
    messageId: row.messageId,
    turnId: row.turnId,
    source,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The client's view of a stored block (no session / turn ids, no source args). */
export function toUiBlock(block: StoredBlock): UiBlock {
  const { sessionId: _session, messageId: _message, turnId: _turn, source: _source, createdAt: _created, ...ui } = block;
  return ui;
}

/** JSON of props within the stored cap; an oversized value is stored as {} (the renderer shows the fallback). */
function propsJson(props: unknown): string {
  return jsonBytes(props) <= GENUI_LIMITS.storedPropsMaxBytes ? JSON.stringify(props ?? {}) : "{}";
}

function stateJson(state: unknown): string | null {
  if (state === undefined || state === null) return null;
  return jsonBytes(state) <= GENUI_LIMITS.stateMaxBytes ? JSON.stringify(state) : null;
}

/** Saves the finished blocks of a turn with its stored reply (once, after the reply row exists). */
export async function saveTurnBlocks(input: { sessionId: string; messageId: string; turnId: string; blocks: TurnBlockDraft[] }): Promise<void> {
  const rows: Prisma.ChatBlockCreateManyInput[] = input.blocks
    .filter((block) => !block.legacy && !UNSTORED_STATUSES.includes(block.status))
    .map((block) => ({
      id: block.id,
      sessionId: input.sessionId,
      messageId: input.messageId,
      turnId: input.turnId,
      alias: block.alias,
      seq: block.seq,
      component: block.component,
      version: block.version,
      rev: block.rev,
      ownerKind: OWNER_KIND[block.owner.kind],
      ownerRef: block.owner.kind === "turn" ? null : block.owner.ref,
      status: storedBlockStatus(block.status),
      props: propsJson(block.props),
      state: stateJson(block.state),
      fallback: block.fallback,
      source: block.source ? JSON.stringify(block.source) : null,
      supersedes: block.supersedes ?? null,
    }));
  if (rows.length > 0) await db.chatBlock.createMany({ data: rows });
}

/** The blocks of the given replies (history replay, chat-history.ts), in reply then seq order. */
export async function blocksForMessages(messageIds: string[]): Promise<StoredBlock[]> {
  if (messageIds.length === 0) return [];
  const rows = await db.chatBlock.findMany({ where: { messageId: { in: messageIds } }, orderBy: [{ createdAt: "asc" }, { seq: "asc" }] });
  return rows.map(blockFromRow);
}

/** Every block of a session's replies, or with `since` only those changed after it (the session watcher). */
export async function listSessionBlocks(sessionId: string, since?: Date): Promise<UiBlock[]> {
  const rows = await db.chatBlock.findMany({
    where: { sessionId, ...(since ? { updatedAt: { gt: since } } : {}) },
    orderBy: [{ createdAt: "asc" }, { seq: "asc" }],
  });
  return rows.map((row) => toUiBlock(blockFromRow(row)));
}

export async function getBlock(id: string): Promise<StoredBlock | null> {
  const row = await db.chatBlock.findUnique({ where: { id } });
  return row ? blockFromRow(row) : null;
}

/** The writer's ownership condition, checked in the same update as the rev. */
function writerWhere(writer: BlockWriter): Prisma.ChatBlockWhereInput {
  switch (writer.kind) {
    case "turn":
      return { ownerKind: "TURN", turnId: writer.turnId };
    case "run":
      return { ownerKind: "RUN", ownerRef: writer.ref };
    case "action":
      return { ownerKind: "ACTION", ownerRef: writer.ref };
    case "user":
      return { session: { userId: writer.userId } };
  }
}

function onlyStateChange(change: BlockChange): boolean {
  return change.props === undefined && change.status === undefined && change.fallback === undefined && change.source === undefined && change.version === undefined;
}

/** A change that is safe to re-apply on a newer rev: a state merge, or a run's own update. */
function isCommutative(change: BlockChange, writer: BlockWriter): boolean {
  return onlyStateChange(change) || writer.kind === "run";
}

function changeData(current: StoredBlock, change: BlockChange): Prisma.ChatBlockUpdateManyMutationInput | null {
  const data: Prisma.ChatBlockUpdateManyMutationInput = { rev: { increment: 1 } };
  if (change.props !== undefined) {
    if (jsonBytes(change.props) > GENUI_LIMITS.storedPropsMaxBytes) return null;
    data.props = JSON.stringify(change.props);
  }
  if (change.status !== undefined) data.status = storedBlockStatus(change.status);
  if (change.fallback !== undefined) data.fallback = change.fallback;
  if (change.source !== undefined) data.source = JSON.stringify(change.source);
  if (change.version !== undefined) data.version = change.version;
  if (change.state !== undefined) {
    const base = current.state && typeof current.state === "object" ? (current.state as Record<string, unknown>) : {};
    const merged = { ...base, ...change.state };
    if (jsonBytes(merged) > GENUI_LIMITS.stateMaxBytes) return null;
    data.state = JSON.stringify(merged);
  }
  return data;
}

/**
 * One writer's change of a stored block, conditional on `baseRev` and the writer's ownership.
 * The user may change only `state` of blocks in their own sessions. `input` may compute the change
 * from the current row (a run keeps the fields the turn set).
 */
export async function updateBlock(id: string, baseRev: number, input: BlockChangeInput, writer: BlockWriter): Promise<BlockUpdateResult> {
  const where = writerWhere(writer);
  let rev = baseRev;
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = await db.chatBlock.findFirst({ where: { id, ...where } });
    if (!row) return (await getBlock(id)) ? { ok: false, reason: "forbidden" } : { ok: false, reason: "not_found" };
    const current = blockFromRow(row);
    const change = typeof input === "function" ? input(current) : input;
    if (!change) return { ok: false, reason: "skipped", block: current };
    if (writer.kind === "user" && !onlyStateChange(change)) return { ok: false, reason: "forbidden" };
    const data = changeData(current, change);
    if (!data) return { ok: false, reason: "too_large", block: current };
    const { count } = await db.chatBlock.updateMany({ where: { id, rev, ...where }, data });
    if (count === 1) {
      const saved = await getBlock(id);
      if (saved) return { ok: true, block: saved };
      return { ok: false, reason: "not_found" };
    }
    const latest = await getBlock(id);
    if (!latest) return { ok: false, reason: "not_found" };
    if (attempt > 0 || !isCommutative(change, writer)) return { ok: false, reason: "conflict", block: latest };
    rev = latest.rev; // re-apply the commutative change once on the current rev
  }
  return { ok: false, reason: "conflict" };
}

/** A block added to a stored reply after its turn (a form's confirmation card), next to `anchor`. */
export type ReplyBlockDraft = Pick<UiBlock, "component" | "version" | "status" | "owner" | "props" | "fallback"> & { source: BlockSource | null };

/**
 * Adds a block to the reply of `anchor` (same session, reply and turn): the next alias and seq of
 * that reply, and its id appended to the reply's meta.ui so a reload shows it in place.
 */
export async function addReplyBlock(anchor: StoredBlock, draft: ReplyBlockDraft): Promise<StoredBlock> {
  const id = await db.$transaction(async (tx) => {
    const siblings = await tx.chatBlock.findMany({ where: { messageId: anchor.messageId, turnId: anchor.turnId }, select: { id: true, alias: true, seq: true }, orderBy: { seq: "asc" } });
    const aliasNumber = Math.max(0, ...siblings.map((row) => Number(row.alias.slice(1)) || 0)) + 1;
    const row = await tx.chatBlock.create({
      data: {
        id: newBlockId(),
        sessionId: anchor.sessionId,
        messageId: anchor.messageId,
        turnId: anchor.turnId,
        alias: blockAlias(aliasNumber),
        seq: Math.max(-1, ...siblings.map((sibling) => sibling.seq)) + 1,
        component: draft.component,
        version: draft.version,
        rev: 0,
        ownerKind: OWNER_KIND[draft.owner.kind],
        ownerRef: draft.owner.kind === "turn" ? null : draft.owner.ref,
        status: storedBlockStatus(draft.status),
        props: propsJson(draft.props),
        fallback: draft.fallback,
        source: draft.source ? JSON.stringify(draft.source) : null,
      },
    });
    if (anchor.messageId) {
      const reply = await tx.chatMessage.findUnique({ where: { id: anchor.messageId }, select: { meta: true } });
      const meta = parseJson<Record<string, unknown>>(reply?.meta ?? null) ?? {};
      const ui = meta.ui as ReplyUiMeta | undefined;
      const order = ui?.v === 1 && Array.isArray(ui.blocks) ? ui.blocks : siblings.map((sibling) => sibling.id);
      await tx.chatMessage.update({ where: { id: anchor.messageId }, data: { meta: JSON.stringify({ ...meta, ui: replyUiMeta([...order.map((blockId) => ({ id: blockId })), row]) }) } });
    }
    return row.id;
  });
  return (await getBlock(id))!;
}

/** A run's or an approval's change of every block it owns (e.g. run-progress Running → Done). */
export async function updateBlocksByOwner(owner: Extract<BlockOwner, { kind: "run" | "action" }>, change: BlockChangeInput): Promise<StoredBlock[]> {
  const rows = await db.chatBlock.findMany({ where: { ownerKind: OWNER_KIND[owner.kind], ownerRef: owner.ref } });
  const updated: StoredBlock[] = [];
  for (const row of rows) {
    const result = await updateBlock(row.id, row.rev, change, owner);
    if (result.ok) updated.push(result.block);
  }
  return updated;
}
