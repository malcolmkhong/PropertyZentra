/// <reference types="bun-types" />
/**
 * GenUI engine, phases 3 / 4: parallel read calls, ui_show, earlier blocks and anchors, run-owned
 * blocks and block context — runChatTurn with stub ChatTurnDeps (fixtures/engine-stubs.ts).
 */
import { describe, expect, test } from "bun:test";
import { looksLikeToolCallJson, parseModelStep, parseToolCall, stepInReasoning, withoutIds } from "@/lib/ai/chat-protocol";
import { buildWireHistory, uiShownLine, type StoredChatMessage } from "@/lib/ai/chat-history";
import { withBlockPlacement } from "@/lib/ai/chat-blocks";
import { uiShowCall } from "@/lib/ai/chat-steps";
import { asksOnlyForInformation } from "@/lib/ai/chat-guards";
import type { UiBlock } from "@/lib/genui/types";
import type { GateDecision, GateInput } from "@/lib/ai/tools/gate";
import type { ActionProposal } from "@/lib/ai/assistants/types";
import { call, executed, listings, runTurn, types, blockEvents } from "./fixtures/engine-stubs";

// ---------------------------------------------------------------- phase 3 / 4: batches, ui_show, earlier blocks, anchors, runs, context

describe("parallel read calls", () => {
  const batch = (...calls: [string, Record<string, unknown>][]) => JSON.stringify({ intent: "lookup", reason: "need_live_data", thought: "Both at once.", calls: calls.map(([tool, args]) => ({ tool, args })) });

  test("parseModelStep: single call, batch with a shared thought, empty batch", () => {
    expect(parseModelStep(call("property_search", { a: 1 }))).toEqual({ thought: "Looking it up.", intent: "lookup", reason: "need_live_data", calls: [{ tool: "property_search", args: { a: 1 }, intent: "lookup", reason: "need_live_data", thought: "Looking it up." }] });
    expect(parseModelStep(batch(["property_search", {}], ["market_stats_get", {}]))?.calls.map((c) => [c.tool, c.thought])).toEqual([["property_search", "Both at once."], ["market_stats_get", "Both at once."]]);
    expect(parseModelStep('{"calls": []}')).toBeNull();
    expect(parseToolCall(batch(["property_search", {}]))).toBeNull();
    expect(looksLikeToolCallJson('{"calls": [{"tool": "x", "args": {')).toBe(true);
  });

  test("reads run concurrently, one AI call, all steps start before any finishes", async () => {
    let running = 0;
    let peak = 0;
    const runTool = async (input: GateInput): Promise<GateDecision> => {
      running++;
      peak = Math.max(peak, running);
      input.onExecute?.();
      await new Promise((resolve) => setTimeout(resolve, 10));
      running--;
      return input.toolName === "property_search" ? listings("a") : executed({ summary: "stats", data: { series: [{ name: "KLCC", points: [1, 2] }] } });
    };
    const { result, events, calls } = await runTurn([batch(["property_search", {}], ["market_stats_get", {}]), "Both are shown."], runTool);
    expect(peak).toBe(2);
    expect(calls).toHaveLength(2);
    // skeletons appear as the gate runs each call (after all steps started); finishes stay in call order.
    // test-chart has no skeleton shape: it shows nothing until its final block
    expect(types(events)).toEqual(["thinking", "step_started", "step_started", "block_start", "step_finished", "block_end", "step_finished", "block_end", "thinking"]);
    expect(blockEvents(events).map((e) => (e.type === "block_patch" ? e.type : `${e.block.alias}:${e.type}`))).toEqual(["b1:block_start", "b1:block_end", "b2:block_end"]);
    expect(result.blocks.map((b) => b.component)).toEqual(["test-cards", "test-chart"]);
    const resultContent = calls[1].messages?.at(-1)?.content ?? "";
    expect(resultContent.match(/^TOOL_RESULT for /gm)).toHaveLength(2);
    expect(resultContent.match(/<<<UNTRUSTED_DATA kind="tool_result"/g)).toHaveLength(2);
  });

  test("autoMerge inside a batch: two chart look-ups at once make one chart", async () => {
    const runTool = async (input: GateInput): Promise<GateDecision> => executed({ summary: "s", data: { series: [{ name: String(input.args.scopeValue), points: [1, 2] }] } });
    const { result } = await runTurn([batch(["market_stats_get", { scopeValue: "KLCC" }], ["market_stats_get", { scopeValue: "Mont Kiara" }]), "Both charted."], runTool);
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]).toMatchObject({ component: "test-chart", props: { series: [{ name: "KLCC" }, { name: "Mont Kiara" }] } });
    expect(result.checks).toContain("ui_merge");
  });

  test("autoMerge inside a batch with requested views (S1 shape) and an into to the loading first call: one chart, no ui_fallback", async () => {
    const runTool = async (input: GateInput): Promise<GateDecision> => {
      input.onExecute?.();
      return executed({ summary: "s", data: { series: [{ name: String(input.args.scopeValue), points: [1, 2] }] } });
    };
    const step = JSON.stringify({ intent: "lookup", reason: "need_live_data", thought: "Both.", calls: [
      { tool: "market_stats_get", args: { scopeValue: "KLCC" }, view: { component: "test-chart" } },
      { tool: "market_stats_get", args: { scopeValue: "Mont Kiara" }, view: { component: "test-chart", into: "b1" } },
      { tool: "market_stats_get", args: { scopeValue: "Bangsar" }, view: { component: "test-chart" } },
    ] });
    const { result, events } = await runTurn([step, "All three charted."], runTool);
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0].props).toMatchObject({ series: [{ name: "KLCC" }, { name: "Mont Kiara" }, { name: "Bangsar" }] });
    // a chart has no skeleton shape: one final block, no skeleton
    expect(blockEvents(events).filter((e) => e.type === "block_start")).toHaveLength(0);
    expect(blockEvents(events).filter((e) => e.type === "block_end")).toHaveLength(1);
    expect(result.checks).not.toContain("ui_fallback");
  });

  test("a batch with one gated call: the allowed read gets skeleton + block, the gated one only its action-card", async () => {
    const proposal: ActionProposal = { approvalId: "apr_9", state: "PENDING", tool: "market_stats_get", title: "Market statistics", needsApproval: true, preview: { changes: [], notes: [] }, createdAt: "2026-12-07T10:00:00.000Z" };
    const runTool = async (input: GateInput): Promise<GateDecision> => {
      // the gated call answers first: its card must still never come with a chart skeleton
      if (input.toolName === "market_stats_get") return { outcome: "PENDING_APPROVAL", approvalId: "apr_9", proposal, message: "needs approval" };
      await new Promise((resolve) => setTimeout(resolve, 5));
      input.onExecute?.();
      return listings("a");
    };
    const { result, events } = await runTurn([batch(["property_search", {}], ["market_stats_get", {}]), "Listings shown; the statistics wait for approval."], runTool);
    expect(types(events)).toEqual(["thinking", "step_started", "step_started", "block_start", "step_finished", "block_end", "step_finished", "block_end", "action_proposed", "thinking"]);
    const blockLog = blockEvents(events).map((e) => (e.type === "block_patch" ? e.type : `${e.block.alias}:${e.type}:${e.block.component}`));
    expect(blockLog).toEqual(["b1:block_start:test-cards", "b1:block_end:test-cards", "b2:block_end:action-card"]);
    expect(blockLog.some((line) => line.includes("test-chart"))).toBe(false);
    expect(result.blocks.map((b) => [b.alias, b.component, b.status])).toEqual([["b1", "test-cards", "ready"], ["b2", "action-card", "ready"]]);
  });

  test("a change and a 4th call in a batch are refused; the reads still run", async () => {
    const ran: string[] = [];
    const runTool = async (input: GateInput): Promise<GateDecision> => {
      ran.push(input.toolName);
      return listings("a");
    };
    const { result } = await runTurn([batch(["property_search", {}], ["viewing_cancel", { id: "v1" }], ["property_get", {}], ["areas_list", {}]), "Done."], runTool);
    expect(ran).toEqual(["property_search", "property_get"]);
    expect(result.tools.map((t) => [t.tool, Boolean(t.error)])).toEqual([["property_search", false], ["viewing_cancel", true], ["property_get", false], ["areas_list", true]]);
    expect(result.tools[1].error).toContain("never run in a parallel batch");
    expect(result.tools[3].error).toContain("at most 3");
  });
});

describe("ui_show, earlier blocks and anchors", () => {
  const earlier: UiBlock = { id: "blk_old", alias: "b1", component: "test-chart", version: 1, rev: 1, seq: 0, status: "ready", owner: { kind: "turn", step: 0 }, props: { series: [{ name: "KLCC", points: [1] }] }, fallback: "KLCC" };
  const history: StoredChatMessage[] = [
    { role: "USER", content: "KLCC trend" },
    { id: "m1", role: "ASSISTANT", content: "Chart above.", meta: JSON.stringify({ tools: [], ui: { v: 1, blocks: ["blk_old"] } }), blocks: [earlier] },
  ];
  const never = async (): Promise<GateDecision> => {
    throw new Error("ui_show must not reach the gate");
  };

  test('ui_show {"block"} shows the previous block again as a new block that supersedes it', async () => {
    const { result } = await runTurn([call("ui_show", { block: "b1" }), "Here it is again."], never, { history });
    expect(result.tools[0]).toMatchObject({ tool: "ui_show", title: "Show on screen" });
    expect(result.blocks).toHaveLength(1);
    expect(result.blocks[0]).toMatchObject({ alias: "b1", component: "test-chart", supersedes: "blk_old", props: earlier.props, fallback: "KLCC" });
    expect(result.blocks[0].id).not.toBe("blk_old");
  });

  test("ui_show of an unknown block or a data component is a step error, no block", async () => {
    const { result } = await runTurn([call("ui_show", { block: "b9" }), call("ui_show", { component: "test-cards" }), "Nothing to show."], never, { history });
    expect(result.tools.map((t) => Boolean(t.error))).toEqual([true, true]);
    expect(result.blocks).toHaveLength(0);
  });

  test("ui_show of a model-only component builds it from its options", async () => {
    const { result } = await runTurn([call("ui_show", { component: "test-chips", options: { chips: ["Compare these", "Show rentals"] } }), "Pick one below."], never);
    expect(result.blocks[0]).toMatchObject({ component: "test-chips", props: { chips: ["Compare these", "Show rentals"] }, source: { tool: "ui_show" } });
  });

  test("a showing step never backs a claimed change (honesty guard)", async () => {
    const { result } = await runTurn([call("ui_show", { block: "b1" }), "I have updated the price.", "I have updated the price."], never, { history });
    expect(result.checks).toContain("honesty_nudge");
  });

  test("into a previous reply's block: a new merged block that supersedes it", async () => {
    const { result } = await runTurn([call("market_stats_get", {}, { component: "test-chart", into: "b1" }), "Mont Kiara added."], [executed({ summary: "MK", data: { series: [{ name: "Mont Kiara", points: [2] }] } })], { history });
    expect(result.blocks[0]).toMatchObject({ supersedes: "blk_old", props: { series: [{ name: "KLCC" }, { name: "Mont Kiara" }] } });
    expect(result.checks).toContain("ui_merge");
  });

  test("anchors: the first anchor of each block stays; unknown and repeated ones go", async () => {
    const { result } = await runTurn([call("property_search", {}), "Here:\n\n[[b1]]\n\nAgain [[b1]] and [[b7]].\n\nDone."], [listings("a")]);
    expect(result.text).toBe("Here:\n\n[[b1]]\n\nAgain and .\n\nDone.");
  });

  // qa-genui G13
  test("[[ask: …]] at the end of the answer becomes a follow-ups block (after the step blocks), removed from the text", async () => {
    const { result, events } = await runTurn([call("property_search", {}), "One condo in KLCC.\n\n[[ask: Show rentals in KLCC | Compare with Mont Kiara | x]]"], [listings("a")]);
    expect(result.text).toBe("One condo in KLCC.");
    expect(result.blocks.map((b) => [b.alias, b.component])).toEqual([["b1", "test-cards"], ["b2", "follow-ups"]]);
    expect(result.blocks[1].props).toEqual({ chips: ["Show rentals in KLCC", "Compare with Mont Kiara"] });
    expect(result.tools).toHaveLength(1);
    expect(blockEvents(events).at(-1)).toMatchObject({ type: "block_end", block: { component: "follow-ups", status: "ready" } });
  });

  // qa-genui G1
  test('answers about un-anchored blocks say "below"; anchored answers and the turn\'s cards are left as written', () => {
    const shown = [{ component: "market-trend" }];
    expect(withBlockPlacement("The chart above shows a mild decline; see the tables above.", shown, false)).toBe("The chart below shows a mild decline; see the tables below.");
    expect(withBlockPlacement("Review it in the card above.", [{ component: "action-card" }], true)).toBe("Review it in the card above.");
    // the turn's confirmation cards are drawn above the answer
    expect(withBlockPlacement("Review it in the card below.\n\n[[b2]]", [{ component: "action-card" }], true)).toBe("Review it in the card above.\n\n[[b2]]");
    // listing cards below the answer stay "below"
    expect(withBlockPlacement("The listing cards below show three condos.", [{ component: "listing-cards" }], true)).toBe("The listing cards below show three condos.");
    expect(withBlockPlacement("Chart:\n\n[[b1]]\n\nThe chart above.", shown, false)).toBe("Chart:\n\n[[b1]]\n\nThe chart above.");
  });

  // qa-genui G3
  test("ui_show shorthands become the full form (action-form {tool, values}, follow-ups {chips})", () => {
    const shorthand = uiShowCall({ tool: "ui_show", args: { tool: "alert_write", values: { area: "Mont Kiara" }, title: "New alert" } });
    expect(shorthand.args).toEqual({ component: "action-form", options: { tool: "alert_write", values: { area: "Mont Kiara" }, title: "New alert" } });
    expect(uiShowCall({ tool: "ui_show", args: { component: "action-form", tool: "alert_write" } }).args).toEqual({ component: "action-form", options: { tool: "alert_write" } });
    expect(uiShowCall({ tool: "ui_show", args: { chips: ["More"] } }).args).toEqual({ component: "follow-ups", options: { chips: ["More"] } });
    const full = { tool: "ui_show", args: { component: "action-form", options: { tool: "lead_write" } } };
    expect(uiShowCall(full)).toBe(full);
    expect(uiShowCall({ tool: "ui_show", args: { block: "b1" } }).args).toEqual({ block: "b1" });
  });

  test("history replay drops anchors", () => {
    const wire = buildWireHistory([{ role: "USER", content: "q" }, { role: "ASSISTANT", content: "Look:\n\n[[b1]]\n\nNice.", meta: "{}" }], "next").map((m) => m.content).join("\n");
    expect(wire).not.toContain("[[b1]]");
  });
});

describe("run-owned blocks and block context", () => {
  test("a background run (running + data.runRef) owns its block: status running, stored", async () => {
    const { result } = await runTurn([call("market_stats_get", {}), "The run started."], [executed({ summary: "started", running: true, data: { runRef: "run_1", series: [{ name: "Run", points: [1] }] } })]);
    expect(result.blocks[0]).toMatchObject({ status: "running", owner: { kind: "run", ref: "run_1" } });
  });

  test("the platform note of a prompt action reaches the model after the message, and history replays it", async () => {
    const note = '[Platform: the user pressed "compare" on b1 test-cards]';
    const { calls } = await runTurn(["Comparing."], [], { platformNote: note });
    expect(calls[0].messages?.at(-1)?.content).toContain(note);
    const wire = buildWireHistory([{ role: "USER", content: "Compare these", meta: JSON.stringify({ context: { blockId: "blk_1", action: "compare", note } }) }], "next").map((m) => m.content).join("\n");
    expect(wire).toContain(note);
  });

  // qa-genui G10: "Which viewing requests do I still need to answer?" → the model also proposed confirming one
  test("a question gets no unasked change: the write step is sent back once, then the model answers", async () => {
    const ran: string[] = [];
    const runTool = async (input: GateInput): Promise<GateDecision> => {
      ran.push(input.toolName);
      return listings("a");
    };
    const { result, calls } = await runTurn([call("viewing_cancel", { id: "v1" }), "Two viewing requests still need an answer."], runTool, { userMessage: "Which viewing requests do I still need to answer?" });
    expect(ran).toEqual([]);
    expect(result.checks).toContain("unasked_change_nudge");
    expect(calls[1].messages?.at(-1)?.content).toContain("only asks for information");
    expect(result.text).toBe("Two viewing requests still need an answer.");
  });

  test("asksOnlyForInformation: questions vs change requests (en / ms / zh)", () => {
    for (const text of ["Which viewing requests do I still need to answer?", "What is the cheapest home loan rate?", "Show me condos in KLCC", "Berapa harga median di Mont Kiara?", "哪些看房请求还没回复？"]) expect(asksOnlyForInformation(text)).toBe(true);
    for (const text of ["Cancel my viewing at M Suites", "Can you change the price to RM 700,000?", "Yes, go ahead", "Show me the alert form so I can set up an alert", "Change the asking price of the Kiaraville listing to RM 700,000.", "取消我的看房预约", "Revoke the API key named qa-genui-key."]) expect(asksOnlyForInformation(text)).toBe(false);
  });

  test("a call the model left in its reasoning runs when the text only announces it; questions and long answers stay answers", () => {
    const reasoning = 'Plan first. {"intent": "lookup", "reason": "need_live_data", "thought": "Both.", "calls": [{"tool": "areas_list", "args": {"areas": ["KLCC"]}}]}';
    expect(stepInReasoning("I'll pull the area figures for both areas.", reasoning)?.calls.map((c) => c.tool)).toEqual(["areas_list"]);
    expect(stepInReasoning("Which area do you mean?", reasoning)).toBeNull();
    expect(stepInReasoning("x".repeat(500), reasoning)).toBeNull();
    expect(stepInReasoning("Short.", "no call here")).toBeNull();
  });

  test('result texts lose "(run <id>)" whole (no empty brackets)', () => {
    expect(withoutIds('Workflow "Blog" started in the background (run cmx2s24uc00qnrjhaaopfzkcb). Its result follows.')).toBe('Workflow "Blog" started in the background. Its result follows.');
  });

  test('UI shown line: a replay that already names its component ("market trend …") is not doubled', () => {
    const block: UiBlock = { id: "blk_1", alias: "b2", component: "market-trend", version: 1, rev: 1, seq: 0, status: "ready", owner: { kind: "turn", step: 0 }, props: {}, fallback: "market trend KLCC · psf" };
    expect(uiShownLine([block])).toBe("UI shown: b2 market trend KLCC · psf");
  });
});
