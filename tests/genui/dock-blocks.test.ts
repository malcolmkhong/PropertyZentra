// genui-dock unit tests (P1-T3, P3-T4): live block events and parallel steps, the dock's block map,
// reply ordering, inline anchors, run result posts, visible blocks and the renderer's no-view paths.
// Pure — no DB, no network.
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { UiBlock } from "@/lib/genui/types";
import { advanceLiveTurn } from "@/components/chat/use-dock-turn";
import {
  anchoredAliases, blockMapOf, blockProposals, mergeBlocks, replyBlocks, replyParts, runBlockOf, supersededBlockIds, withAddedBlockIds, withoutAnchors,
} from "@/components/chat/chat-blocks";
import { visibleBlocks } from "@/components/genui/message-blocks";
import { BlockRenderer } from "@/components/genui/block-renderer";
import type { ChatMessage, LiveTurn } from "@/components/chat/chat-types";

const block = (n: number, over: Partial<UiBlock> = {}): UiBlock => ({
  id: `blk_${n}`, alias: `b${n}`, component: "data-table", version: 1, rev: 1, seq: n - 1, status: "ready",
  owner: { kind: "turn", step: n - 1 }, props: { columns: ["A"], rows: [["x"]] }, fallback: `table ${n}`, ...over,
});
const emptyTurn = (): LiveTurn => ({ steps: [], openSteps: 0, actions: [], reasoning: [], blocks: {} });
const reply = (ids: string[] | null, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "m1", role: "ASSISTANT", content: "answer", createdAt: "2026-12-07T10:00:00.000Z", meta: ids ? { ui: { v: 1, blocks: ids } } : {}, ...over,
});

describe("live turn: block stream events", () => {
  test("block_start → block_end replaces the skeleton; a stale event is ignored", () => {
    let turn = advanceLiveTurn(emptyTurn(), { type: "block_start", block: block(1, { rev: 0, status: "loading", props: { expected: 8 } }) });
    expect(turn.blocks.blk_1.status).toBe("loading");
    turn = advanceLiveTurn(turn, { type: "block_end", block: block(1) });
    expect(turn.blocks.blk_1).toMatchObject({ status: "ready", rev: 1 });
    const same = advanceLiveTurn(turn, { type: "block_end", block: block(1, { rev: 0, status: "loading" }) });
    expect(same).toBe(turn); // no re-render for a stale rev
  });
  test("block_end without block_start inserts the block (data-table, action-card)", () => {
    const turn = advanceLiveTurn(emptyTurn(), { type: "block_end", block: block(2) });
    expect(Object.keys(turn.blocks)).toEqual(["blk_2"]);
  });
  test("block_patch applies only newer revs and only to known blocks", () => {
    let turn = advanceLiveTurn(emptyTurn(), { type: "block_end", block: block(1) });
    turn = advanceLiveTurn(turn, { type: "block_patch", id: "blk_1", rev: 2, set: { fallback: "merged" } });
    expect(turn.blocks.blk_1).toMatchObject({ rev: 2, fallback: "merged", status: "ready" });
    expect(advanceLiveTurn(turn, { type: "block_patch", id: "blk_1", rev: 2, set: { fallback: "old" } })).toBe(turn);
    expect(advanceLiveTurn(turn, { type: "block_patch", id: "blk_9", rev: 5, set: { fallback: "x" } })).toBe(turn);
  });
  test("other events keep working (steps, reasoning)", () => {
    const turn = advanceLiveTurn(advanceLiveTurn(emptyTurn(), { type: "step_started", step: { tool: "t", title: "T" } }), { type: "reasoning_delta", step: 1, text: "hi" });
    expect(turn.steps).toHaveLength(1);
    expect(turn.openSteps).toBe(1);
    expect(turn.reasoning[1].text).toBe("hi");
  });
  test("parallel reads: all start, then each finish replaces its own step in call order", () => {
    let turn = emptyTurn();
    for (const tool of ["a", "b", "c"]) turn = advanceLiveTurn(turn, { type: "step_started", step: { tool, title: tool } });
    expect(turn.openSteps).toBe(3);
    turn = advanceLiveTurn(turn, { type: "step_finished", step: { tool: "a", title: "a", summary: "done a" } });
    turn = advanceLiveTurn(turn, { type: "step_finished", step: { tool: "b", title: "b", summary: "done b" } });
    expect(turn.steps.map((step) => step.summary ?? "open")).toEqual(["done a", "done b", "open"]);
    expect(turn.openSteps).toBe(1);
    expect(advanceLiveTurn({ ...turn, openSteps: 0 }, { type: "step_finished", step: { tool: "x", title: "x" } }).steps).toHaveLength(3);
  });
});

describe("inline anchors and run posts", () => {
  const blocks = [block(1), block(2)];
  test("a block renders at its first anchor; repeats and unknown aliases are dropped; the rest stays after the text", () => {
    const text = "Intro.\n\n[[b2]]\n\nMiddle [[b9]] text [[b2]].\n\nEnd.";
    expect([...anchoredAliases(text, blocks)]).toEqual(["b2"]);
    expect(replyParts(text, blocks).map((part) => (part.kind === "text" ? part.text : part.block.alias))).toEqual(["Intro.", "b2", "Middle  text .\n\nEnd."]);
    expect(withoutAnchors(text)).toBe("Intro.\n\nMiddle  text .\n\nEnd.");
  });
  test("while typing, a half-typed anchor at the end is hidden; complete text is untouched", () => {
    expect(replyParts("See [[b", blocks, true)).toEqual([{ kind: "text", text: "See" }]);
    expect(replyParts("See [[b1]", blocks, true)).toEqual([{ kind: "text", text: "See" }]);
    expect(replyParts("Array [", blocks)).toEqual([{ kind: "text", text: "Array [" }]);
  });
  test("a run's result post points at its progress block (by block id or run ref)", () => {
    const run = block(5, { component: "run-progress", owner: { kind: "run", ref: "run-7" }, status: "running" });
    const map = blockMapOf([run]);
    expect(runBlockOf(reply(null, { meta: { blockRef: "run-7" } }), map)?.id).toBe("blk_5");
    expect(runBlockOf(reply(null, { meta: { blockId: "blk_5" } }), map)?.id).toBe("blk_5");
    expect(runBlockOf(reply(null, { meta: { blockRef: "run-elsewhere" } }), map)).toBeUndefined();
  });
});

describe("block map", () => {
  test("highest rev wins; force replaces; unchanged map keeps identity", () => {
    const map = blockMapOf([block(1, { rev: 3 })]);
    expect(mergeBlocks(map, [block(1, { rev: 2 })])).toBe(map);
    expect(mergeBlocks(map, [block(1, { rev: 4, fallback: "new" })]).blk_1.fallback).toBe("new");
    expect(mergeBlocks(map, [block(1, { rev: 1, fallback: "rolled back" })], true).blk_1.fallback).toBe("rolled back");
  });
  test("a reply's blocks come from meta.ui in seq order; no meta.ui → null (legacy adapter)", () => {
    const map = blockMapOf([block(2, { seq: 1 }), block(1, { seq: 0 })]);
    expect(replyBlocks(reply(["blk_2", "blk_1", "blk_missing"]), map)?.map((b) => b.id)).toEqual(["blk_1", "blk_2"]);
    expect(replyBlocks(reply(null), map)).toBeNull();
  });
  test("superseded ids and block proposals", () => {
    const proposal = { approvalId: "ap1", state: "PROPOSED" };
    const map = blockMapOf([block(1, { supersedes: "blk_old" }), block(2, { component: "action-card", owner: { kind: "action", ref: "ap1" }, props: { proposal } })]);
    expect([...supersededBlockIds(map)]).toEqual(["blk_old"]);
    expect(blockProposals(map)).toEqual([proposal as never]);
  });
  test("created blocks join the reply right after their source block", () => {
    const messages = [reply(["blk_1", "blk_3"])];
    const next = withAddedBlockIds(messages, "blk_1", ["blk_9"]);
    expect(next[0].meta?.ui?.blocks).toEqual(["blk_1", "blk_9", "blk_3"]);
    expect(withAddedBlockIds(next, "blk_1", ["blk_9"])[0]).toBe(next[0]);
  });
});

describe("message blocks", () => {
  test("errors are removed and an action-card already shown as the reply's card is not repeated", () => {
    const shown = visibleBlocks([
      block(3, { seq: 2 }),
      block(1, { status: "error", seq: 0 }),
      block(2, { component: "action-card", owner: { kind: "action", ref: "ap1" }, seq: 1 }),
      block(4, { component: "action-card", owner: { kind: "action", ref: "ap2" }, seq: 3 }),
    ], new Set(["ap1"]));
    expect(shown.map((b) => b.id)).toEqual(["blk_3", "blk_4"]);
  });
});

describe("block renderer without a view (fallback paths)", () => {
  const handlers = { lang: "en" as const, updateBlocks: () => {}, sendPrompt: async () => true };
  const render = (b: UiBlock, role: "ADMIN" | "AGENT" | "USER" = "USER") =>
    renderToStaticMarkup(createElement(BlockRenderer, { block: b, lang: "en", role, isDesktop: true, readOnly: false, handlers }));
  test("unknown component → its fallback text", () => {
    expect(render(block(1, { component: "no-such-thing", fallback: "Plain text of the block" }))).toContain("Plain text of the block");
  });
  test("error → nothing; cancelled → 'Stopped'; loading unknown → placeholder", () => {
    expect(render(block(1, { status: "error" }))).toBe("");
    expect(render(block(1, { status: "cancelled", component: "no-such-thing" }))).toContain("Stopped");
    expect(render(block(1, { status: "loading", component: "no-such-thing" }))).toContain("data-block-placeholder");
  });
  test("an empty fallback renders nothing rather than an empty paragraph", () => {
    expect(render(block(1, { component: "no-such-thing", fallback: "  " }))).toBe("");
  });
});
