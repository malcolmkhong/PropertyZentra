/** AI calendar tools: catalog/permission wiring and the pure slot-picker spec contract. */
import { describe, expect, test } from "bun:test";
import { slotPickerSpec, type SlotPickerProps } from "@/components/genui/blocks/slot-picker/spec";
import { TOOLS, toolByName } from "@/lib/ai/tools/catalog";
import { DEFAULT_MATRIX } from "@/lib/ai/permission-catalog";
import { GENUI_LIMITS, UI_SHOW_TOOL, type PresentInput } from "@/lib/genui/types";

const baseInput = (tool: string): PresentInput => ({
  tool,
  args: {},
  outcome: "EXECUTED",
  role: "USER",
  language: "en",
});

const slots = [
  { startsAt: "2026-12-16T01:00:00.000Z", label: "9:00 am", available: true },
  { startsAt: "2026-12-16T02:00:00.000Z", label: "10:00 am", available: false, reason: "Already booked" },
];

describe("AI calendar tool wiring", () => {
  test("catalog has the six free-form tools with the required effects and roles", () => {
    expect(toolByName("viewing_slots")?.catalogId).toBe("L7");
    expect(toolByName("viewing_slots")?.effect).toBe("read");
    for (const name of ["calendar_entry_write", "appointment_propose_time", "appointment_respond_proposal", "availability_write", "appointment_mark_no_show"]) {
      expect(toolByName(name)?.effect).toBe("write");
      expect(toolByName(name)?.argsHint).toBeTruthy();
    }
    expect(new Set(TOOLS.map((tool) => tool.name)).size).toBe(TOOLS.length);
    expect(toolByName("appointment_update")?.argsHint).toContain("PROPOSED");
    expect(toolByName("appointment_update")?.argsHint).toContain("NO_SHOW");
  });

  test("L7 is a safe read; L8-L12 stay behind confirmation", () => {
    expect(DEFAULT_MATRIX.L7).toBe("ALLOWED");
    for (const id of ["L8", "L9", "L10", "L11", "L12"]) expect(DEFAULT_MATRIX[id]).toBe("APPROVAL");
  });
});

describe("slot-picker spec", () => {
  const props: SlotPickerProps = {
    propertyId: "prop_1",
    propertyTitle: "Sunway Velocity Two",
    date: "2026-12-16",
    slots,
    mode: "booking",
  };

  test("props schema accepts the tool grid and rejects a bad date", () => {
    expect(slotPickerSpec.props.safeParse(props).success).toBe(true);
    expect(slotPickerSpec.props.safeParse({ ...props, date: "16-12-2026" }).success).toBe(false);
    expect(slotPickerSpec.whenToUse.length).toBeLessThanOrEqual(GENUI_LIMITS.whenToUseMaxChars);
  });

  test("viewing_slots result presents the grid without changing availability", () => {
    const source = slotPickerSpec.sources.find((entry) => entry.tool === "viewing_slots");
    expect(source).toBeDefined();
    const shown = source!.present({
      ...baseInput("viewing_slots"),
      result: { summary: "2 slots", data: { kind: "viewing_slots", timezone: "Asia/Kuala_Lumpur", ...props } },
    }, {} as never);
    expect(shown?.props.slots[0].available).toBe(true);
    expect(shown?.props.slots[1].reason).toBe("Already booked");
  });

  test("ui_show shorthand and propose actions point at the right write tools", () => {
    const source = slotPickerSpec.sources.find((entry) => entry.tool === UI_SHOW_TOOL);
    const shown = source!.present({
      ...baseInput(UI_SHOW_TOOL),
      args: { component: "slot-picker", options: props },
    }, {} as never);
    expect(shown?.props.propertyId).toBe("prop_1");
    expect(slotPickerSpec.actions.choose).toEqual({ kind: "propose", tool: "viewing_request_create" });
    expect(slotPickerSpec.actions.hold).toEqual({ kind: "propose", tool: "viewing_request_create" });
    expect(slotPickerSpec.actions.chooseReschedule).toEqual({ kind: "propose", tool: "appointment_propose_time" });
  });
});
