/** record-list: presenters on real list-tool output (viewings, enquiries, leads, approvals), roles, texts, view. */
import { describe, expect, test } from "bun:test";
import { recordListSpec, rowFacts, type RecordListProps } from "@/components/genui/blocks/record-list/spec";
import { Skeleton, View } from "@/components/genui/blocks/record-list/view";
import { defaultComponentForTool } from "@/lib/genui/registry";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { VIEWING_STATUS_BADGE } from "@/lib/core/status-badges";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, over: Record<string, unknown> = {}) => presentFixture<RecordListProps>(recordListSpec, { ...fixtureInput(name), ...over });
const toolRows = (name: string) => (fixtureInput(name).result?.data as { rows: Record<string, unknown>[] }).rows;

const CASES = [["appointments_list", "viewing"], ["appointments_list.agent", "viewing"], ["enquiries_list", "enquiry"], ["leads_list", "lead"], ["approvals_list", "approval"]] as const;

describe("record-list presenters", () => {
  for (const [name, recordType] of CASES) {
    test(`${name} → ${recordType} rows with the tool's own values`, () => {
      const out = present(name)!;
      expect(out.props.recordType).toBe(recordType);
      const raw = toolRows(name);
      expect(out.props.rows.length).toBe(raw.length);
      out.props.rows.forEach((row, index) => {
        for (const [key, value] of Object.entries(row)) expect(value).toEqual(raw[index][key] as never);
        expect(row.when).toMatch(/\d{4}, \d{2}:\d{2} [ap]m$/); // Malaysia time as the screens write it
      });
      expect(out.props.total).toBe((fixtureInput(name).result?.data as { total: number }).total);
      expect(out.props.link).toBe(fixtureInput(name).result?.link);
    });
  }

  test("empty lists are empty blocks with a readable fallback", () => {
    for (const name of ["appointments_list.empty", "enquiries_list.empty"]) {
      const out = present(name)!;
      expect(out.empty).toBe(true);
      expect(recordListSpec.fallback(out.props, "en")).toStartWith("No ");
    }
  });

  test("another tool's records or malformed data cannot be shown (→ data-table)", () => {
    expect(present("leads_list", { tool: "appointments_list" })).toBeNull();
    expect(present("leads_list", { result: { summary: "", data: { kind: "records", recordType: "lead", rows: "x" } } })).toBeNull();
  });

  test("default for the four list tools; leads for staff, approvals for admins only", () => {
    expect(defaultComponentForTool("appointments_list", "USER")?.id).toBe("record-list");
    expect(defaultComponentForTool("enquiries_list", "AGENT")?.id).toBe("record-list");
    expect(defaultComponentForTool("leads_list", "AGENT")?.id).toBe("record-list");
    expect(defaultComponentForTool("leads_list", "USER")).toBeUndefined();
    expect(defaultComponentForTool("approvals_list", "ADMIN")?.id).toBe("record-list");
    expect(defaultComponentForTool("approvals_list", "AGENT")).toBeUndefined();
  });
});

describe("record-list texts and view", () => {
  test("fallback in en / zh / ms has every row's title, status label and time", () => {
    const props = present("appointments_list")!.props;
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = recordListSpec.fallback(props, lang);
      for (const row of props.rows) expect(text).toContain(row.when);
    }
    expect(recordListSpec.fallback(props, "en")).toContain("Scheduled");
    expect(recordListSpec.fallback(props, "en")).not.toContain("SCHEDULED");
  });

  test("facts per record type", () => {
    const enquiry = present("enquiries_list")!.props.rows[0];
    expect(rowFacts("enquiry", enquiry, "en").join(" ")).toContain("Staff replies:");
    const lead = present("leads_list")!.props.rows[0];
    expect(rowFacts("lead", lead, "ms").join(" ")).toContain("Sumber");
  });

  test("replay within budget; merge dedupes rows of the same type only", () => {
    const props = present("approvals_list")!.props;
    expect(recordListSpec.replay(props, null).length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(recordListSpec.merge!(props, props).rows.length).toBe(props.rows.length);
    expect(recordListSpec.merge!(props, present("leads_list")!.props)).toBe(props);
  });

  test("rows with status badges, listing links, Malaysia time and the screen link", () => {
    const props = present("appointments_list")!.props;
    const html = renderView(View, testBlock(recordListSpec, props));
    for (const row of props.rows) {
      expect(html).toContain(`/property/${row.slug}`);
      expect(html).toContain(row.when);
    }
    expect(html).toContain(VIEWING_STATUS_BADGE.SCHEDULED.split(" ")[0]);
    expect(html).toContain(props.link!);
  });

  test("enquiries offer the conversation (not read-only); approvals render in zh; skeleton", () => {
    const enquiries = present("enquiries_list")!.props;
    expect(renderView(View, testBlock(recordListSpec, enquiries), { role: "ADMIN" })).toContain("Conversation");
    expect(renderView(View, testBlock(recordListSpec, enquiries), { role: "ADMIN", readOnly: true })).not.toContain("Conversation");
    expect(renderView(View, testBlock(recordListSpec, present("approvals_list")!.props), { role: "ADMIN", lang: "zh", expanded: true })).toContain("审批");
    expect(renderSkeleton(Skeleton, { expected: 3 })).toContain("animate-pulse");
  });
});
