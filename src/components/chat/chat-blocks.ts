/**
 * The dock's copy of the conversation's GenUI blocks (docs/AI-GENUI.md): one map by block id, fed
 * by the stream, the stored reply, session reads (`blocksSince`) and block interactions. Highest
 * `rev` wins everywhere, so a late or repeated read never undoes a newer change.
 */
import type { ActionProposal } from "@/lib/ai/assistants/types";
import { ACTION_CARD_COMPONENT, isNewerRev, type UiBlock } from "@/lib/genui/types";
import type { BlockMap, ChatMessage } from "./chat-types";

/**
 * `blocks` merged into `map` (a block replaces the kept one only when its rev is newer).
 * `force`: replace regardless of rev — rolling back an optimistic state change, or the server's
 * current block after a conflict.
 */
export function mergeBlocks(map: BlockMap, blocks: readonly UiBlock[], force = false): BlockMap {
  let next: Record<string, UiBlock> | null = null;
  for (const block of blocks) {
    const current = (next ?? map)[block.id];
    if (!force && !isNewerRev(current, block.rev)) continue;
    next ??= { ...map };
    next[block.id] = block;
  }
  return next ?? map;
}

/** The map built from one list (a full session read). */
export function blockMapOf(blocks: readonly UiBlock[] | undefined): BlockMap {
  return mergeBlocks({}, blocks ?? []);
}

/** A reply's own blocks in reply order (seq), or null for a reply without `meta.ui` (legacy adapter). */
export function replyBlocks(message: ChatMessage, map: BlockMap): UiBlock[] | null {
  const ids = message.meta?.ui?.blocks;
  if (!ids) return null;
  return ids.flatMap((id) => (map[id] ? [map[id]] : [])).sort((a, b) => a.seq - b.seq);
}

/** Ids of blocks a later reply updated (they show "Updated below"). */
export function supersededBlockIds(map: BlockMap): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const block of Object.values(map)) if (block.supersedes) ids.add(block.supersedes);
  return ids;
}

/** Confirmation cards held by `action-card` blocks (props `{ proposal }`), so their live status is watched like the reply's own cards. */
export function blockProposals(map: BlockMap): ActionProposal[] {
  const found: ActionProposal[] = [];
  for (const block of Object.values(map)) {
    const proposal = block.component === ACTION_CARD_COMPONENT ? (block.props as { proposal?: ActionProposal } | null)?.proposal : undefined;
    if (proposal?.approvalId) found.push(proposal);
  }
  return found;
}

/**
 * The progress block of the background run whose result `message` posts (meta.blockRef / blockId), when
 * that block is in this chat: the post then shows as one quiet line under the card. A run started
 * elsewhere (an approved card in the Approval Center) has none, and its post shows as a reply.
 */
export function runBlockOf(message: ChatMessage, map: BlockMap): UiBlock | undefined {
  const { blockRef, blockId } = message.meta ?? {};
  if (blockId && map[blockId]) return map[blockId];
  if (!blockRef) return undefined;
  return Object.values(map).find((block) => block.owner.kind === "run" && block.owner.ref === blockRef);
}

/** An inline block anchor in the answer text: `[[b2]]` = the reply's block b2 goes here (only replies with blocks). */
const BLOCK_ANCHOR_SPLIT = /\[\[(b[1-9]\d{0,2})\]\]/;
/** The start of an anchor still being typed at the end of the revealed text ("[[b", "[[b1]"). */
const PARTIAL_ANCHOR_END = /\[(?:\[(?:b\d{0,3}\]?)?)?$/;

export type ReplyPart = { kind: "text"; text: string } | { kind: "block"; block: UiBlock };

/** Aliases with an anchor in the answer (their blocks render there, the others after the text). */
export function anchoredAliases(content: string, blocks: readonly UiBlock[]): ReadonlySet<string> {
  const known = new Set(blocks.map((block) => block.alias));
  const pieces = content.split(BLOCK_ANCHOR_SPLIT);
  return new Set(pieces.filter((piece, index) => index % 2 === 1 && known.has(piece)));
}

/**
 * The answer split at its anchors: text, then the anchored block, then text… Each block appears at
 * its first anchor; repeated anchors and aliases that are not blocks of this reply are dropped. A
 * reply revealed by typing (`typing`) may end in a half-typed anchor, which is hidden until it is complete.
 */
export function replyParts(text: string, blocks: readonly UiBlock[], typing = false): ReplyPart[] {
  const byAlias = new Map(blocks.map((block) => [block.alias, block]));
  const used = new Set<string>();
  const parts: ReplyPart[] = [];
  let pending = "";
  (typing ? text.replace(PARTIAL_ANCHOR_END, "") : text).split(BLOCK_ANCHOR_SPLIT).forEach((piece, index) => {
    if (index % 2 === 0) { pending += piece; return; }
    const block = byAlias.get(piece);
    if (!block || used.has(piece)) return;
    used.add(piece);
    if (pending.trim()) parts.push({ kind: "text", text: pending.trim() });
    pending = "";
    parts.push({ kind: "block", block });
  });
  if (pending.trim()) parts.push({ kind: "text", text: pending.trim() });
  return parts;
}

/** The answer without its anchors (Copy). */
export function withoutAnchors(text: string): string {
  return text.split(BLOCK_ANCHOR_SPLIT).filter((_, index) => index % 2 === 0).join("").replace(/\n{3,}/g, "\n\n").trim();
}

/** `added` block ids listed in the reply that holds `afterId`, right after it (a propose action created a card). */
export function withAddedBlockIds(messages: ChatMessage[], afterId: string, added: readonly string[]): ChatMessage[] {
  if (added.length === 0) return messages;
  return messages.map((message) => {
    const ids = message.meta?.ui?.blocks;
    if (!ids?.includes(afterId)) return message;
    const fresh = added.filter((id) => !ids.includes(id));
    if (fresh.length === 0) return message;
    const at = ids.indexOf(afterId) + 1;
    return { ...message, meta: { ...message.meta, ui: { v: 1, blocks: [...ids.slice(0, at), ...fresh, ...ids.slice(at)] } } };
  });
}
