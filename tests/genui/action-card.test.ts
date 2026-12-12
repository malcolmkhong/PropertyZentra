/** action-card: the wildcard proposal presenter (a real ActionProposal), texts, the wrapped confirmation card. */
import { describe, expect, test } from "bun:test";
import { actionCardSpec, type ActionCardProps } from "@/components/genui/blocks/action-card/spec";
import { Skeleton, View } from "@/components/genui/blocks/action-card/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const proposalInput = () => fixtureInput("action-proposal");
const present = (over: Record<string, unknown> = {}) => presentFixture<ActionCardProps>(actionCardSpec, { ...proposalInput(), ...over });

describe("action-card presenter", () => {
  test("a prepared change → props are the proposal as written", () => {
    const out = present()!;
    expect(out.props.proposal).toEqual(proposalInput().action!);
    expect(actionCardSpec.sources).toEqual([expect.objectContaining({ tool: "*" })]);
    expect(actionCardSpec.sources[0].default).toBeUndefined();
  });

  test("PENDING_APPROVAL presents too; executed steps and malformed proposals do not", () => {
    expect(present({ outcome: "PENDING_APPROVAL" })).not.toBeNull();
    expect(present({ outcome: "EXECUTED", result: { summary: "done" } })).toBeNull();
    expect(present({ action: undefined })).toBeNull();
    expect(present({ action: { ...proposalInput().action!, state: "SOMETHING" } })).toBeNull();
  });
});

describe("action-card texts", () => {
  const props = present()!.props;

  test("fallback in en / zh / ms names the change and its before → after", () => {
    const change = props.proposal.preview.changes[0];
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = actionCardSpec.fallback(props, lang);
      expect(text).toContain(props.proposal.title);
      expect(text).toContain(`${change.label}: ${change.before} → ${change.after}`);
    }
    expect(actionCardSpec.fallback(props, "ms")).toStartWith("Perubahan yang disediakan:");
  });

  test("replay within budget", () => {
    const replay = actionCardSpec.replay(props, null);
    expect(replay.length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(replay).toContain("(proposed)");
  });
});

describe("action-card view", () => {
  test("renders the existing confirmation card", () => {
    const props = present()!.props;
    const html = renderView(View, testBlock(actionCardSpec, props), { role: "AGENT" });
    expect(html).toContain(props.proposal.title);
    expect(html).toContain(props.proposal.preview.target!.label);
    expect(html).toContain(props.proposal.preview.changes[0].after!);
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
