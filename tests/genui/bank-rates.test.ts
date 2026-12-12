/** bank-rates: presenter on real bank_rates_get output (data and the older table-only shape), options, texts, merge, views. */
import { describe, expect, test } from "bun:test";
import { bankRatesSpec, parseRateText, type BankRatesProps } from "@/components/genui/blocks/bank-rates/spec";
import { Skeleton, View } from "@/components/genui/blocks/bank-rates/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, options: Record<string, unknown> = {}, over: Record<string, unknown> = {}) =>
  presentFixture<BankRatesProps>(bankRatesSpec, { ...fixtureInput(name), ...over }, options);

type Row = { id: string; bank: string; name: string; type: string; rateFrom: number; rateTo: number | null; margin: number; maxTenure: number };
const rowsOf = (name: string) => (fixtureInput(name).result!.data as { rows: Row[] }).rows;

describe("bank-rates presenter", () => {
  test("every product of the tool's data, in the tool's order, with its raw numbers", () => {
    const rows = rowsOf("bank_rates_get.data");
    const out = present("bank_rates_get.data")!;
    expect(out.empty).toBe(false);
    expect(out.props.items).toHaveLength(rows.length);
    out.props.items.forEach((item, index) => {
      const row = rows[index];
      expect(item).toMatchObject({ id: row.id, bank: row.bank, product: row.name, type: row.type, rateFrom: row.rateFrom, rateTo: row.rateTo, margin: row.margin, maxTenure: row.maxTenure });
    });
    expect(out.props.total).toBe(rows.length);
    expect(out.props.banks).toBeGreaterThan(0);
    expect(out.props.filterType).toBeUndefined();
  });

  test("the lowest rate is the minimum of the tool's products", () => {
    const rows = rowsOf("bank_rates_get.data");
    const out = present("bank_rates_get.data")!;
    const min = Math.min(...rows.map((row) => row.rateFrom));
    expect(bankRatesSpec.fallback(out.props, "en")).toContain(`at ${min.toFixed(2)}%`);
    for (const row of rows.filter((candidate) => candidate.rateFrom === min)) expect(bankRatesSpec.fallback(out.props, "en")).toContain(`${row.bank} ${row.name}`);
  });

  test("a filtered call keeps its filter", () => {
    const out = present("bank_rates_get.islamic")!;
    expect(out.props.filterType).toBe("ISLAMIC");
    expect(out.props.items.every((item) => item.type === "ISLAMIC")).toBe(true);
  });

  test("results without data (older replies) are read from the tool's table", () => {
    const table = fixtureInput("bank_rates_get").result!.table!;
    const out = present("bank_rates_get")!;
    expect(out.props.items).toHaveLength(table.rows.length);
    expect(out.props.items[0]).toEqual({ bank: String(table.rows[0][0]), product: String(table.rows[0][1]), type: "ISLAMIC", ...parseRateText(String(table.rows[0][3]))! });
    expect(parseRateText("from 3.70%")).toEqual({ rateFrom: 3.7, rateTo: null });
    expect(parseRateText("3.70% – 4.10%")).toEqual({ rateFrom: 3.7, rateTo: 4.1 });
    expect(parseRateText("n/a")).toBeNull();
    // a table of something else is not a rates table (→ data-table)
    expect(present("bank_rates_get", {}, { result: { summary: "", table: { columns: ["Name", "Value"], rows: [["a", 1]] } } })).toBeNull();
  });

  test("no products → empty block; malformed data → table, else nothing", () => {
    expect(present("bank_rates_get", {}, { result: { summary: "No active loan products." } })!.empty).toBe(true);
    expect(present("bank_rates_get", {}, { result: { summary: "", data: { kind: "loan_products", rows: [], total: 0 } } })!.empty).toBe(true);
    const table = fixtureInput("bank_rates_get").result!.table!;
    expect(present("bank_rates_get", {}, { result: { summary: "", data: "oops", table } })!.props.items).toHaveLength(table.rows.length);
    expect(present("bank_rates_get", {}, { result: { summary: "", data: "oops" } })).toBeNull();
  });

  test("options: a title and a first tab that has products in this result", () => {
    const source = bankRatesSpec.sources[0];
    expect(source.default).toBe(true);
    const out = present("bank_rates_get.data", { tab: "ISLAMIC", title: "Cheapest rates" })!;
    expect(out.props).toMatchObject({ tab: "ISLAMIC", title: "Cheapest rates" });
    expect(source.checkOptions!(fixtureInput("bank_rates_get.data"), { tab: "ISLAMIC" })).toBe(true);
    expect(source.checkOptions!(fixtureInput("bank_rates_get.islamic"), { tab: "CONVENTIONAL" })).toBe(false);
    expect(bankRatesSpec.options!.safeParse({ tab: "OTHER" }).success).toBe(false);
    expect(bankRatesSpec.options!.safeParse({ rate: 3 }).success).toBe(false);
    expect(source.skeleton!({ limit: 3 }, {})).toEqual({ expected: 3 });
  });
});

describe("bank-rates texts", () => {
  const props = present("bank_rates_get.data")!.props;

  test("fallback in en / zh / ms lists every product with its rate", () => {
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = bankRatesSpec.fallback(props, lang);
      expect(text.split("\n")).toHaveLength(props.items.length + 1);
      expect(text).toContain("3.70% – 4.10%");
    }
    expect(bankRatesSpec.fallback({ items: [] }, "zh")).toBe("没有找到有效的房贷产品。");
  });

  test("replay within budget, with the lowest rate and the tab", () => {
    const replay = bankRatesSpec.replay(props, { tab: "ISLAMIC" });
    expect(replay.length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(replay).toContain("lowest 3.70%");
    expect(replay).toContain("tab islamic");
  });

  test("merge adds the other look-up's products once, sorted by rate", () => {
    const islamic = present("bank_rates_get.islamic")!.props;
    const conventional = { items: props.items.filter((item) => item.type === "CONVENTIONAL") };
    const merged = bankRatesSpec.merge!(conventional, islamic);
    expect(merged.items).toHaveLength(props.items.length);
    expect(merged.items.map((item) => item.rateFrom)).toEqual([...merged.items.map((item) => item.rateFrom)].sort((a, b) => a - b));
    expect(bankRatesSpec.merge!(merged, islamic).items).toHaveLength(props.items.length);
  });
});

describe("bank-rates view", () => {
  const props = present("bank_rates_get.data")!.props;

  test("tabs with counts, both layouts, the lowest rate marked, first 6 rows + Show all", () => {
    const html = renderView(View, testBlock(bankRatesSpec, props));
    expect(html).toContain("Conventional");
    expect(html).toContain("Islamic");
    expect(html).toContain('role="tablist"');
    expect(html).toContain("@[420px]:hidden"); // stacked list (narrow)
    expect(html).toContain("hidden overflow-x-auto rounded-lg border bg-card @[420px]:block"); // table (regular / wide)
    expect(html.match(/>Lowest</g)?.length).toBe(4); // 2 products share 3.70% × list + table
    expect(html).toContain(`Show all ${props.items.length}`);
    expect(html).toContain('href="/banking"');
    const expanded = renderView(View, testBlock(bankRatesSpec, props), { expanded: true });
    expect(expanded).not.toContain("Show all");
  });

  test("a filtered result has no tabs; the chosen tab shows its products only", () => {
    expect(renderView(View, testBlock(bankRatesSpec, present("bank_rates_get.islamic")!.props))).not.toContain('role="tablist"');
    const html = renderView(View, testBlock(bankRatesSpec, { ...props, tab: "ISLAMIC" }), { expanded: true });
    expect(html).not.toContain("HSBC Home Loan");
    expect(html).toContain("HouzKEY (Islamic)");
  });

  test("an open calculator is the site's loan calculator, prefilled with the product's rate", () => {
    const hsbc = props.items.find((item) => item.product === "HSBC Home Loan")!;
    const html = renderView(View, testBlock(bankRatesSpec, props, { state: { calc: hsbc.id } }), { state: { calc: hsbc.id } });
    expect(html).toContain("Monthly payment at 3.70% — HSBC Malaysia HSBC Home Loan");
    expect(html).toContain("Monthly instalment");
    expect(html).toContain("3.70%");
    expect(html).toContain('id="blk_test-calc-price"');
  });

  test("labels in the reader's language; empty result", () => {
    expect(renderView(View, testBlock(bankRatesSpec, props), { lang: "zh" })).toContain("伊斯兰融资");
    expect(renderView(View, testBlock(bankRatesSpec, { items: [] }))).toContain("No active home-loan products found.");
  });

  test("skeleton", () => {
    expect(renderSkeleton(Skeleton, { expected: 3 })).toContain("animate-pulse");
  });
});
