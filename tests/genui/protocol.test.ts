/// <reference types="bun-types" />
/**
 * GenUI protocol (GENUI-DESIGN.md §8.1 "Protocol"): the `view` key of a tool call, the prompt section
 * and the "UI shown" history line. Engine turns: protocol-blocks.test.ts and protocol-turns.test.ts;
 * shared stubs: fixtures/engine-stubs.ts.
 */
import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { parseToolCall } from "@/lib/ai/chat-protocol";
import { TOOLS } from "@/lib/ai/tools/catalog";
import { buildWireHistory, uiShownLine, type StoredChatMessage } from "@/lib/ai/chat-history";
import { uiPromptSection } from "@/lib/genui/prompt";
import { defineComponent, type UiBlock } from "@/lib/genui/types";
import { type CardsProps, cardsSpec, tableSpec, followUpsSpec, call, listings } from "./fixtures/engine-stubs";

// ---------------------------------------------------------------- protocol

describe("parseToolCall view key", () => {
  test("legacy forms parse as before (no view)", () => {
    expect(parseToolCall('{"tool":"property_search","args":{"area":"KLCC"}}')).toEqual({ tool: "property_search", args: { area: "KLCC" } });
    expect(parseToolCall('{"thought":"Search.","tool":"property_search","args":{}}')).toEqual({ tool: "property_search", args: {}, thought: "Search." });
  });
  test("view object, none and invalid views are kept raw", () => {
    expect(parseToolCall(call("property_search", {}, { component: "test-cards", into: "b1" }))?.view).toEqual({ component: "test-cards", into: "b1" });
    expect(parseToolCall(call("property_search", {}, "none"))?.view).toBe("none");
    expect(parseToolCall(call("property_search", {}, 42))?.view).toBe(42);
    expect(parseToolCall('{"tool":"x","args":{},"view":null}')).toEqual({ tool: "x", args: {} });
  });
  test("a view nested in args moves out of the args (the top-level one wins)", () => {
    expect(parseToolCall('{"tool":"property_search","args":{"status":"ACTIVE","view":"none"}}')).toEqual({ tool: "property_search", args: { status: "ACTIVE" }, view: "none" });
    expect(parseToolCall('{"tool":"property_search","args":{"view":"none"},"view":{"component":"data-table"}}')).toEqual({ tool: "property_search", args: {}, view: { component: "data-table" } });
  });
  test('an "into" inside the view options moves to the view', () => {
    expect(parseToolCall(call("market_stats_get", {}, { component: "market-trend", options: { metric: "psf", into: "b1" } }))?.view).toEqual({ component: "market-trend", into: "b1", options: { metric: "psf" } });
    expect(parseToolCall(call("market_stats_get", {}, { component: "market-trend", options: { into: "b1" } }))?.view).toEqual({ component: "market-trend", into: "b1" });
  });
  test("no catalog tool takes a view argument (so moving it out is safe)", () => {
    const withView = TOOLS.filter((tool) => /\bview\b/.test(tool.argsHint));
    expect(withView.map((tool) => tool.name)).toEqual([]);
  });
  test("view inside a code fence with prose", () => {
    expect(parseToolCall('Sure:\n{"tool":"property_search","args":{},"view":{"component":"data-table"}}')?.view).toEqual({ component: "data-table" });
  });
});


// ---------------------------------------------------------------- prompt and history

describe("prompt section", () => {
  test("rules: blocks are below the answer, anchors preferred; automatic components with only a title get no line", () => {
    const section = uiPromptSection("USER", ["property_search"], [tableSpec, cardsSpec]);
    expect(section).toContain('"view"');
    expect(section).toContain('say "below"');
    expect(section).toContain("[[b1]]");
    expect(section).not.toContain("cards above");
    expect(section).not.toContain("- data-table");
    expect(section).not.toContain("- test-cards");
  });
  test("a component the model must choose gets its whenToUse and enum options; automatic ones only tools and options", () => {
    const chart = defineComponent<CardsProps, { metric?: "price" | "psf" }>({
      ...cardsSpec,
      id: "test-chart",
      whenToUse: "A price trend chart.",
      options: z.object({ metric: z.enum(["price", "psf"]).optional() }),
      sources: [{ tool: "property_search", present: () => null }],
      merge: undefined,
    });
    const auto = defineComponent<CardsProps, { metric?: "price" | "psf" }>({ ...chart, id: "test-auto", sources: [{ tool: "property_search", default: true, present: () => null }, { tool: "market_stats_get", present: () => null }] });
    const section = uiPromptSection("USER", ["property_search", "market_stats_get"], [cardsSpec, chart, auto]);
    expect(section).toContain("- test-chart: property_search. A price trend chart. Options: metric (price|psf).");
    expect(section).toContain("- test-auto: property_search*, market_stats_get. Options: metric (price|psf).");
  });
  test("follow-ups are asked for with the [[ask: …]] marker", () => {
    const section = uiPromptSection("USER", ["property_search"], [cardsSpec, followUpsSpec]);
    expect(section).toContain("[[ask:");
    expect(section).not.toContain("- follow-ups");
  });
  test("components of tools the assistant does not have are left out", () => {
    expect(uiPromptSection("USER", ["market_stats_get"], [cardsSpec])).toBe("");
  });
  test("no reachable component → no section", () => {
    expect(uiPromptSection("USER", ["property_search"], [])).toBe("");
  });
});

describe("history UI line", () => {
  const block = (over: Partial<UiBlock>): UiBlock => ({ id: "blk_1", alias: "b1", component: "test-cards", version: 1, rev: 1, seq: 0, status: "ready", owner: { kind: "turn", step: 0 }, props: {}, fallback: "8 listings in KLCC", ...over });
  test("UI shown line from the blocks (fallback text for components the registry does not know)", () => {
    expect(uiShownLine([block({ alias: "b2", seq: 1, fallback: "rates" }), block({})])).toBe("UI shown: b1 test-cards (8 listings in KLCC); b2 test-cards (rates)");
    expect(uiShownLine([])).toBe("");
  });
  test("only the latest reply replays its blocks", () => {
    const meta = JSON.stringify({ tools: [{ tool: "property_search", title: "Search", summary: "8 listings" }], ui: { v: 1, blocks: ["blk_1"] } });
    const history: StoredChatMessage[] = [
      { role: "USER", content: "first" },
      { role: "ASSISTANT", content: "old", meta, blocks: [block({ fallback: "OLD" })] },
      { role: "USER", content: "second" },
      { role: "ASSISTANT", content: "new", meta, blocks: [block({})] },
    ];
    const wire = buildWireHistory(history, "third").map((m) => m.content).join("\n");
    expect(wire).toContain("UI shown: b1 test-cards (8 listings in KLCC)");
    expect(wire).not.toContain("OLD");
  });
});
