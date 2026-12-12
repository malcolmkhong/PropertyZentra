/** action-form: ui_show presenter, field catalog, role guard, submit args, texts, view. */
import { describe, expect, test } from "bun:test";
import { actionFormSpec, fieldValueFor, formValues, submitArgs, type ActionFormProps } from "@/components/genui/blocks/action-form/spec";
import { FORM_TOOLS, FORM_TOOL_NAMES } from "@/components/genui/blocks/action-form/fields";
import { Skeleton, View } from "@/components/genui/blocks/action-form/view";
import { toolByName } from "@/lib/ai/tools/catalog";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const input = (over: Record<string, unknown> = {}) => ({ ...fixtureInput("ui_show.action-form"), ...over });
const present = (over: Record<string, unknown> = {}, options: Record<string, unknown> = {}) => presentFixture<ActionFormProps>(actionFormSpec, input(over), options);

describe("action-form catalog", () => {
  test("every form tool is a write tool of the catalog and its fields are tool arguments", () => {
    for (const name of FORM_TOOL_NAMES) {
      const tool = toolByName(name)!;
      expect(tool.effect).toBe("write");
      // property_update takes "any field of property_create_draft" (price included)
      if (name !== "property_update") for (const field of FORM_TOOLS[name].fields) expect(tool.argsHint).toContain(field.name);
      expect(actionFormSpec.actions[name]).toEqual({ kind: "propose", tool: name });
    }
    expect(actionFormSpec.sources).toHaveLength(1);
    expect(actionFormSpec.sources[0].tool).toBe("ui_show");
  });
});

describe("action-form presenter", () => {
  test("ui_show args → the tool and its prefilled values (from args when no options are passed)", () => {
    const out = present()!;
    expect(out.props.tool).toBe("alert_write");
    expect(out.props.values).toEqual({ property: "binjai-8-compact-1-1-bedroom-investor-unit-tenant-in-place-3", targetPrice: 700000, condition: "BELOW" });
    expect(out.props.title).toBe("Alert for Binjai 8");
  });

  test("validated options from the engine win; unknown fields and wrong choices are dropped", () => {
    const out = present({ role: "AGENT" }, { tool: "lead_write", values: { name: "Aina", status: "won", colour: "red", notes: "  call after 6  " } })!;
    expect(out.props.values).toEqual({ name: "Aina", notes: "call after 6" });
    expect(actionFormSpec.options!.safeParse({ tool: "user_delete" }).success).toBe(false);
  });

  test("a role that cannot call the tool gets no form; another ui_show component is not mine", () => {
    expect(present({ role: "USER" }, { tool: "lead_write" })).toBeNull();
    expect(present({ role: "AGENT" }, { tool: "lead_write" })).not.toBeNull();
    expect(present({ args: { component: "follow-ups", options: { chips: ["a b"] } } })).toBeNull();
  });
});

describe("action-form submit", () => {
  test("values are typed per field; required fields gate the submit; fixed args are added", () => {
    const field = FORM_TOOLS.alert_write.fields.find((one) => one.name === "targetPrice")!;
    expect(fieldValueFor(field, "RM 900,000")).toBe(900000);
    expect(fieldValueFor(field, "abc")).toBeUndefined();
    expect(submitArgs("alert_write", { property: "x-slug", targetPrice: "900000", condition: "below" })).toEqual({ action: "create", property: "x-slug", targetPrice: 900000, condition: "BELOW" });
    expect(submitArgs("alert_write", { property: "x-slug" })).toBeNull();
    expect(submitArgs("enquiry_reply", { inquiryId: "inq1", message: "Is it still available?" })).toEqual({ inquiryId: "inq1", message: "Is it still available?" });
    expect(formValues("profile_update", { bio: "x".repeat(3000) }).bio).toHaveLength(2000);
  });
});

describe("action-form texts and view", () => {
  const props = present()!.props;

  test("fallback in en / zh / ms lists the prefilled values; replay within budget", () => {
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = actionFormSpec.fallback(props, lang);
      expect(text).toContain("700000");
      expect(text).toContain("Below");
    }
    const replay = actionFormSpec.replay(props, { submitted: "ap1" });
    expect(replay.length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(replay).toContain("submitted for review");
    expect(replay).not.toContain("700000");
  });

  test("renders the fields prefilled with a Review change button; read-only and submitted states", () => {
    const html = renderView(View, testBlock(actionFormSpec, props));
    expect(html).toContain('value="700000"');
    expect(html).toContain("Review change");
    expect(html).toContain("Alert for Binjai 8");
    expect(renderView(View, testBlock(actionFormSpec, props), { readOnly: true })).toContain("disabled");
    const submitted = renderView(View, testBlock(actionFormSpec, props), { state: { submitted: "ap1" }, lang: "ms" });
    expect(submitted).toContain("Disediakan — sahkan pada kad dalam perbualan ini.");
    expect(submitted).not.toContain("Review change");
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
