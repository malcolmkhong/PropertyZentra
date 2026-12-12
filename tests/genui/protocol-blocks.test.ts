/// <reference types="bun-types" />
/**
 * GenUI engine block events (GENUI-DESIGN.md §8.1 "Protocol"): event order, merge `into`, fallbacks,
 * refused steps, Stop, secrets, cards — runChatTurn with stub ChatTurnDeps (fixtures/engine-stubs.ts).
 */
import { describe, expect, test } from "bun:test";
import type { ActionProposal } from "@/lib/ai/assistants/types";
import { call, executed, listings, gateStub, runTurn, types, blockEvents } from "./fixtures/engine-stubs";

// ---------------------------------------------------------------- engine

describe("engine block events", () => {
  test("default component: skeleton, then the final block; blocks in the result; TOOL_RESULT names the block", async () => {
    const { result, events, calls } = await runTurn([call("property_search", { area: "KLCC", limit: 2 }), "Two condos are in KLCC."], [listings("a", "b")]);
    expect(types(events)).toEqual(["thinking", "step_started", "block_start", "step_finished", "block_end", "thinking"]);
    const [start, end] = blockEvents(events);
    expect(start.type === "block_start" && start.block).toMatchObject({ alias: "b1", component: "test-cards", rev: 0, status: "loading", props: { expected: 2 }, owner: { kind: "turn", step: 0 } });
    expect(end.type === "block_end" && end.block).toMatchObject({ alias: "b1", rev: 1, status: "ready", fallback: "2 listings: Title a, Title b" });
    expect(end.type === "block_end" && end.block.id).toBe(start.type === "block_start" ? start.block.id : "");
    expect("source" in (end.type === "block_end" ? end.block : {})).toBe(false);
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]).toMatchObject({ alias: "b1", seq: 0, status: "ready", source: { tool: "property_search", step: 0, args: { area: "KLCC", limit: 2 } } });
    expect(calls[1].messages?.at(-1)?.content).toContain("[shown to the user as b1 test-cards: do not repeat its rows in the answer]");
    expect(result.checks).not.toContain("ui_fallback");
  });

  test("view.into merges into the earlier block (block_patch, ui_merge, one block)", async () => {
    const { result, events } = await runTurn(
      [call("property_search", { area: "KLCC" }), call("property_search", { area: "Mont Kiara" }, { component: "test-cards", into: "b1" }), "KLCC and Mont Kiara listings are shown."],
      [listings("a"), listings("b", "c")],
    );
    expect(types(events)).toEqual(["thinking", "step_started", "block_start", "step_finished", "block_end", "thinking", "step_started", "step_finished", "block_patch", "thinking"]);
    const patch = blockEvents(events).find((e) => e.type === "block_patch");
    expect(patch).toMatchObject({ rev: 2, set: { fallback: "3 listings: Title a, Title b, Title c" } });
    expect(result.checks).toContain("ui_merge");
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]).toMatchObject({ rev: 2, props: { items: [{ slug: "a" }, { slug: "b" }, { slug: "c" }] } });
  });

  test("autoMerge: a later default step of a chart joins the turn's chart; lists without autoMerge stay apart", async () => {
    const series = (name: string) => executed({ summary: name, data: { series: [{ name, points: [1, 2] }] } });
    const { result, events } = await runTurn(
      [call("market_stats_get", { scopeValue: "KLCC" }), call("property_search", { area: "KLCC" }), call("market_stats_get", { scopeValue: "Mont Kiara" }), call("property_search", { area: "Mont Kiara" }), "Both areas are charted."],
      [series("KLCC"), listings("a"), series("Mont Kiara"), listings("b")],
    );
    expect(result.blocks.map((b) => [b.alias, b.component])).toEqual([["b1", "test-chart"], ["b2", "test-cards"], ["b3", "test-cards"]]);
    expect(result.blocks[0]).toMatchObject({ props: { series: [{ name: "KLCC" }, { name: "Mont Kiara" }] }, fallback: "KLCC, Mont Kiara" });
    expect(blockEvents(events).filter((e) => e.type === "block_patch")).toHaveLength(1);
    expect(result.checks.filter((c) => c === "ui_merge")).toHaveLength(1);
    expect(result.checks).not.toContain("ui_fallback");
  });

  // qa-genui G2: the model asked for the chart with options (a title) — still one chart
  test("autoMerge also applies to a requested view without into; another component stays apart", async () => {
    const series = (name: string) => executed({ summary: name, data: { series: [{ name, points: [1] }] } });
    const { result } = await runTurn(
      [call("market_stats_get", { scopeValue: "A" }), call("market_stats_get", { scopeValue: "B" }, { component: "test-chart" }), call("market_stats_get", { scopeValue: "C" }, { component: "data-table" }), "Two areas charted."],
      [series("A"), series("B"), executed({ summary: "t", table: { columns: ["A"], rows: [[1]] } })],
    );
    expect(result.blocks.map((b) => b.component)).toEqual(["test-chart", "data-table"]);
    expect(result.blocks[0]).toMatchObject({ props: { series: [{ name: "A" }, { name: "B" }] } });
    expect(result.checks).not.toContain("ui_fallback");
  });

  test("an invalid into or component falls back to the default (ui_fallback), never fails the step", async () => {
    const { result } = await runTurn(
      [call("property_search", { area: "A" }, { component: "test-cards", into: "b9" }), call("property_search", { area: "B" }, { component: "no-such-thing" }), "Done searching twice."],
      [listings("a"), listings("b")],
    );
    expect(result.checks.filter((c) => c === "ui_fallback")).toHaveLength(2);
    expect(result.blocks.map((b) => [b.alias, b.component])).toEqual([["b1", "test-cards"], ["b2", "test-cards"]]);
    expect(result.tools.every((t) => !t.error)).toBe(true);
  });

  test('"view": "none" shows nothing', async () => {
    const { result, events } = await runTurn([call("property_search", {}, "none"), "Nothing to show."], [listings("a")]);
    expect(blockEvents(events)).toHaveLength(0);
    expect(result.blocks).toHaveLength(0);
  });

  test("a refused step shows no skeleton and stores no block", async () => {
    const { result, events } = await runTurn([call("property_search", {}), "The search is not available."], [{ outcome: "FORBIDDEN", reason: "Not for you." }]);
    expect(types(events)).toEqual(["thinking", "step_started", "step_finished", "thinking"]);
    expect(result.blocks).toHaveLength(0);
  });

  test("a step that fails while running removes its skeleton (block_end error), stores no block", async () => {
    const { result, events } = await runTurn([call("property_search", {}), "The search failed."], async (input) => {
      input.onExecute?.();
      return { outcome: "ERROR", reason: "Database down." };
    });
    expect(types(events)).toEqual(["thinking", "step_started", "block_start", "step_finished", "block_end", "thinking"]);
    expect(blockEvents(events)[1]).toMatchObject({ type: "block_end", block: { status: "error" } });
    expect(result.blocks).toHaveLength(0);
  });

  test("Stop before the gate: the step never runs, nothing is shown or stored", async () => {
    const controller = new AbortController();
    let ran = false;
    const { result, events } = await runTurn([call("property_search", {})], async (input) => { ran = true; return gateStub(input, listings("a")); }, { signal: controller.signal }, (event) => {
      if (event.type === "step_started") controller.abort();
    });
    expect(result.stopped).toBe(true);
    expect(result.checks).toContain("stopped");
    expect(ran).toBe(false);
    expect(blockEvents(events)).toHaveLength(0);
    expect(result.blocks).toHaveLength(0);
  });

  test("Stop with a loading block (ui_show): it ends cancelled and is not stored", async () => {
    const controller = new AbortController();
    const { result, events } = await runTurn([call("ui_show", { component: "test-chips", options: { chips: ["More"] } })], [], { signal: controller.signal }, (event) => {
      if (event.type === "block_start") controller.abort();
    });
    expect(result.stopped).toBe(true);
    expect(blockEvents(events).map((e) => (e.type === "block_patch" ? e.type : `${e.type}:${e.block.status}`))).toEqual(["block_start:loading", "block_end:cancelled"]);
    expect(result.blocks).toHaveLength(0);
  });

  test("ALLOWED read: the skeleton appears when the gate runs the tool, then the final block", async () => {
    const order: string[] = [];
    const { events } = await runTurn([call("property_search", { limit: 3 }), "Found one."], async (input) => {
      order.push("gate decided");
      input.onExecute?.();
      order.push("tool runs");
      return listings("a");
    }, {}, (event) => {
      if (event.type === "block_start") order.push("block_start");
    });
    expect(order).toEqual(["gate decided", "block_start", "tool runs"]);
    expect(blockEvents(events).map((e) => (e.type === "block_patch" ? e.type : `${e.type}:${e.block.status}`))).toEqual(["block_start:loading", "block_end:ready"]);
    expect(blockEvents(events)[0]).toMatchObject({ block: { component: "test-cards", props: { expected: 3 } } });
  });

  test("a gate that does not report the run (deferral): skeleton then final block once it returns EXECUTED", async () => {
    const { events } = await runTurn([call("property_search", {}), "Found one."], async () => listings("a"));
    expect(types(events)).toEqual(["thinking", "step_started", "step_finished", "block_start", "block_end", "thinking"]);
  });

  test("secrets of the turn are masked in block props and events", async () => {
    const secret = "sk-live-SECRET-123456";
    const { result, events } = await runTurn(
      [call("market_stats_get", {}), call("property_search", {}), "Here is what I found."],
      [executed({ summary: "key made", secrets: [secret] }), executed({ summary: "1 listing", data: { items: [{ slug: "a", title: `Leak ${secret}` }] } })],
    );
    expect(JSON.stringify(result.blocks)).not.toContain(secret);
    expect(JSON.stringify(blockEvents(events))).not.toContain(secret);
    expect(result.blocks[0]).toMatchObject({ props: { items: [{ title: "Leak ••••" }] } });
  });

  test("a prepared change becomes an action-card block owned by the approval (no skeleton)", async () => {
    const proposal: ActionProposal = { approvalId: "apr_1", state: "PROPOSED", tool: "viewing_cancel", title: "Cancel viewing", needsApproval: false, preview: { changes: [], notes: [] }, createdAt: "2026-12-07T10:00:00.000Z" };
    const { result, events } = await runTurn([call("viewing_cancel", { id: "v1" }), "The cancellation is ready for your review in the card."], [{ outcome: "PROPOSED", proposal, message: "prepared" }]);
    expect(types(events)).toEqual(["thinking", "step_started", "step_finished", "block_end", "action_proposed", "thinking"]);
    expect(result.blocks[0]).toMatchObject({ component: "action-card", owner: { kind: "action", ref: "apr_1" }, props: { approvalId: "apr_1" } });
  });

  // owner report: "Export the last 50 system logs as a file" — logs_export (U2) is APPROVAL; a file card appeared next to the approval card
  test("a read the matrix gates (APPROVAL → PENDING): no skeleton of its result component, the action-card is its only block", async () => {
    const proposal: ActionProposal = { approvalId: "apr_2", state: "PENDING", tool: "property_search", title: "Search listings", needsApproval: true, preview: { changes: [], notes: [] }, createdAt: "2026-12-07T10:00:00.000Z" };
    const { result, events } = await runTurn([call("property_search", { limit: 50 }), "The search needs an administrator's approval."], [{ outcome: "PENDING_APPROVAL", approvalId: "apr_2", proposal, message: "needs approval" }]);
    expect(types(events)).toEqual(["thinking", "step_started", "step_finished", "block_end", "action_proposed", "thinking"]);
    expect(blockEvents(events).some((e) => e.type === "block_start" || (e.type === "block_end" && e.block.component === "test-cards"))).toBe(false);
    expect(blockEvents(events)[0]).toMatchObject({ type: "block_end", block: { alias: "b1", component: "action-card", status: "ready", owner: { kind: "action", ref: "apr_2" } } });
    expect(result.blocks.map((b) => [b.alias, b.component])).toEqual([["b1", "action-card"]]);
    expect(result.tools[0]).toMatchObject({ pending: true, approvalId: "apr_2" });
  });

  test("a read prepared for review (PROPOSED) shows only its card too", async () => {
    const proposal: ActionProposal = { approvalId: "apr_3", state: "PROPOSED", tool: "property_search", title: "Search listings", needsApproval: true, preview: { changes: [], notes: [] }, createdAt: "2026-12-07T10:00:00.000Z" };
    const { events } = await runTurn([call("property_search", {}), "It is ready for you to submit for approval."], [{ outcome: "PROPOSED", proposal, message: "prepared" }]);
    expect(blockEvents(events).map((e) => (e.type === "block_patch" ? e.type : `${e.type}:${e.block.component}`))).toEqual(["block_end:action-card"]);
  });

  test("a table result without a specific component becomes data-table", async () => {
    const { result } = await runTurn([call("market_stats_get", {}), "Rates are listed."], [executed({ summary: "2 rows", table: { columns: ["Bank", "Rate"], rows: [["A", 3.9], ["B", 4.1]] } })]);
    expect(result.blocks[0]).toMatchObject({ component: "data-table", status: "ready", props: { rows: [["A", 3.9], ["B", 4.1]] } });
  });
});
