/** data-table: the wildcard table presenter on real executor output, column options, caps, texts, views. */
import { describe, expect, test } from "bun:test";
import { dataTableSpec, type DataTableProps } from "@/components/genui/blocks/data-table/spec";
import { Skeleton, View } from "@/components/genui/blocks/data-table/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, options: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  presentFixture<DataTableProps>(dataTableSpec, { ...fixtureInput(name), ...over }, options);

const bigTable = {
  columns: ["Bank", "Rate"],
  rows: Array.from({ length: 60 }, (_, index) => [`Bank ${index}`, `${(3 + index / 100).toFixed(2)}%`]),
};

describe("data-table presenter", () => {
  test("any tool's table, exactly as the tool wrote it", () => {
    for (const name of ["bank_rates_get", "my_listings", "property_get.compare", "media_list"]) {
      const table = fixtureInput(name).result!.table!;
      const out = present(name)!;
      expect(out.props.columns).toEqual(table.columns);
      expect(out.props.rows).toEqual(table.rows);
      expect(out.props.totalRows).toBeUndefined();
    }
    expect(dataTableSpec.sources).toHaveLength(1);
    expect(dataTableSpec.sources[0].tool).toBe("*");
    expect(dataTableSpec.sources[0].default).toBeUndefined();
  });

  test("no table → cannot show; an empty table is an empty block", () => {
    expect(present("property_search")).toBeNull();
    expect(present("bank_rates_get", {}, { result: { summary: "", table: { columns: ["A"], rows: [] } } })!.empty).toBe(true);
  });

  test("rows are capped at 50 with the real total; long cells are clipped", () => {
    const out = present("bank_rates_get", {}, { result: { summary: "", table: bigTable } })!;
    expect(out.props.rows).toHaveLength(50);
    expect(out.props.totalRows).toBe(60);
    const long = present("bank_rates_get", {}, { result: { summary: "", table: { columns: ["Note"], rows: [["x".repeat(500)]] } } })!;
    expect(String(long.props.rows[0][0]).length).toBe(200);
  });

  test("options.columns picks columns of this result, in that order; others fall back", () => {
    const table = fixtureInput("bank_rates_get").result!.table!;
    const wanted = [table.columns[1], table.columns[0]];
    const out = present("bank_rates_get", { columns: wanted })!;
    expect(out.props.columns).toEqual(wanted);
    expect(out.props.rows[0]).toEqual([table.rows[0][1], table.rows[0][0]]);
    const source = dataTableSpec.sources[0];
    expect(source.checkOptions!(fixtureInput("bank_rates_get"), { columns: wanted })).toBe(true);
    expect(source.checkOptions!(fixtureInput("bank_rates_get"), { columns: ["Invented"] })).toBe(false);
  });
});

describe("data-table texts", () => {
  const props = present("bank_rates_get")!.props;

  test("fallback in en / zh / ms is the table as plain text", () => {
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = dataTableSpec.fallback(props, lang);
      expect(text).toContain(props.columns.join(" | "));
      expect(text).toContain(props.rows[0].join(" | "));
    }
  });

  test("replay within budget; merge appends rows of the same shape only", () => {
    expect(dataTableSpec.replay(props, null).length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(dataTableSpec.merge!(props, props).rows).toHaveLength(Math.min(50, props.rows.length * 2));
    const other = present("my_listings")!.props;
    expect(dataTableSpec.merge!(props, other)).toEqual(props);
    const capped = dataTableSpec.merge!({ columns: bigTable.columns, rows: bigTable.rows.slice(0, 50), totalRows: 60 }, { columns: bigTable.columns, rows: bigTable.rows.slice(0, 5) });
    expect(capped.totalRows).toBe(65);
  });
});

describe("data-table view", () => {
  test("cells show enum labels; header buttons sort; 10 rows then Show all", () => {
    const props = present("bank_rates_get", {}, { result: { summary: "", table: { columns: ["Type", "Rate"], rows: [...bigTable.rows.slice(0, 11).map((row) => ["CONVENTIONAL", row[1]])] } } })!.props;
    const html = renderView(View, testBlock(dataTableSpec, props));
    expect(html).toContain(">Conventional<");
    expect(html.match(/<tr class="border-b last:border-0">/g)?.length).toBe(10);
    expect(html).toContain("Show all 11 rows");
    expect(html).toContain("Sort by Rate");
    expect(renderView(View, testBlock(dataTableSpec, props), { expanded: true }).match(/<tr class="border-b last:border-0">/g)?.length).toBe(11);
  });

  test("an old reply keeps exactly the old table (no sort buttons, no footer)", () => {
    const props = present("bank_rates_get")!.props;
    const html = renderView(View, testBlock(dataTableSpec, props, { legacy: true }));
    expect(html).not.toContain("<button");
    expect(html).toContain('<tr class="border-b bg-muted/50"><th class="whitespace-nowrap px-2.5 py-1.5 text-left font-medium text-muted-foreground">');
  });

  test("skeleton", () => {
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
