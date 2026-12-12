/** follow-ups: ui_show presenter, chip rules, prompt action, texts, view. */
import { describe, expect, test } from "bun:test";
import { followUpsSpec, type FollowUpsProps } from "@/components/genui/blocks/follow-ups/spec";
import { Skeleton, View } from "@/components/genui/blocks/follow-ups/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (over: Record<string, unknown> = {}, options: Record<string, unknown> = {}) =>
  presentFixture<FollowUpsProps>(followUpsSpec, { ...fixtureInput("ui_show.follow-ups"), ...over }, options);

describe("follow-ups presenter", () => {
  test("the chips of the ui_show call", () => {
    expect(present()!.props.chips).toEqual(["Show condos in Mont Kiara", "Compare KLCC and Bangsar", "Cheapest home loan rates?"]);
  });

  test("at most 3 chips of 2–60 characters, one line, no duplicates", () => {
    expect(followUpsSpec.options!.safeParse({ chips: ["a", "b", "c", "d"] }).success).toBe(false);
    expect(followUpsSpec.options!.safeParse({ chips: ["x".repeat(61)] }).success).toBe(false);
    const parsed = followUpsSpec.options!.parse({ chips: ["  Show\n more  ", "Show more"] }) as { chips: string[] };
    expect(present({}, parsed)!.props.chips).toEqual(["Show more"]);
  });

  test("another ui_show component or no chips → no block", () => {
    expect(present({ args: { component: "action-form", options: { tool: "alert_write" } } })).toBeNull();
    expect(present({ args: { component: "follow-ups", options: {} } })).toBeNull();
  });

  test("a chip sends its own text (prompt template)", () => {
    expect(followUpsSpec.actions.ask).toEqual({ kind: "prompt", template: { en: "{text}", zh: "{text}", ms: "{text}" } });
  });
});

describe("follow-ups texts and view", () => {
  const props = present()!.props;

  test("fallback in en / zh / ms and replay", () => {
    expect(followUpsSpec.fallback(props, "zh")).toStartWith("推荐问题:");
    for (const lang of ["en", "ms"] as const) for (const chip of props.chips) expect(followUpsSpec.fallback(props, lang)).toContain(chip);
    expect(followUpsSpec.replay(props, null).length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
  });

  test("chips render as buttons; disabled when read-only", () => {
    const html = renderView(View, testBlock(followUpsSpec, props));
    for (const chip of props.chips) expect(html).toContain(chip);
    expect(html.match(/<button/g)?.length).toBe(3);
    expect(renderView(View, testBlock(followUpsSpec, props), { readOnly: true }).match(/disabled=""/g)?.length).toBe(3);
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
