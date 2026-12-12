/// <reference types="bun-types" />
/** Runtime tool policy: a tool step must state why it is needed before it reaches the gate. */
import { describe, expect, test } from "bun:test";
import { parseModelStep } from "@/lib/ai/chat-protocol";
import { toolPolicyProblem } from "@/lib/ai/chat-policy";
import { call, executed, runTurn } from "./fixtures/engine-stubs";

describe("tool policy", () => {
  test("valid intent/reason pairs pass", () => {
    expect(toolPolicyProblem(parseModelStep(call("property_search", {}))!)).toBeNull();
    expect(toolPolicyProblem(parseModelStep(call("property_update", { id: "p1" }))!)).toBeNull();
    expect(toolPolicyProblem(parseModelStep(call("ui_show", { chips: ["More"] }))!)).toBeNull();
  });

  test("missing or mismatched decisions do not run", () => {
    expect(toolPolicyProblem(parseModelStep('{"tool":"property_search","args":{}}')!)).toContain("intent and reason");
    expect(toolPolicyProblem(parseModelStep('{"intent":"lookup","reason":"general_knowledge","tool":"property_search","args":{}}')!)).toContain("lookup requires");
    expect(toolPolicyProblem(parseModelStep('{"intent":"lookup","reason":"need_live_data","tool":"property_update","args":{}}')!)).toContain("lookup cannot");
    expect(toolPolicyProblem(parseModelStep('{"intent":"answer","reason":"general_knowledge","tool":"property_search","args":{}}')!)).toContain("No tool call");
    expect(toolPolicyProblem(parseModelStep('{"intent":"display","reason":"need_live_data","tool":"ui_show","args":{}}')!)).toContain("ui_show requires");
  });

  test("a bad tool step gets one nudge and no gate call", async () => {
    let gateCalls = 0;
    const { result, calls } = await runTurn(
      ['{"thought":"No reason.","tool":"property_search","args":{}}', "Here is general property advice, no tool needed."],
      async () => { gateCalls++; return executed({ summary: "should not run" }); },
    );
    expect(gateCalls).toBe(0);
    expect(result.checks).toContain("tool_policy_nudge");
    expect(calls[1].messages?.at(-1)?.content).toContain("tool policy");
    expect(result.text).toBe("Here is general property advice, no tool needed.");
  });
});
