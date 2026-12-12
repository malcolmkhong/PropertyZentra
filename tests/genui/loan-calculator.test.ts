/** loan-calculator: model-selected presenter on bank_rates_get / property_get, option checks (no invented rate or price), texts, view, maths. */
import { describe, expect, test } from "bun:test";
import { loanCalculatorSpec, startValues, type LoanCalculatorProps } from "@/components/genui/blocks/loan-calculator/spec";
import { Skeleton, View } from "@/components/genui/blocks/loan-calculator/view";
import { DEFAULT_LOAN_INPUTS, loanStartValues, monthlyInstalment, yearlySchedule } from "@/components/finance/loan-math";
import { resolveView, present as presentStep, specIndex } from "@/lib/genui/present";
import { dataTableSpec } from "@/components/genui/blocks/data-table/spec";
import { bankRatesSpec } from "@/components/genui/blocks/bank-rates/spec";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, options: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => {
  const input = { ...fixtureInput(name), ...over };
  const source = loanCalculatorSpec.sources.find((candidate) => candidate.tool === input.tool)!;
  const out = source.present(input, options);
  return out ? { props: loanCalculatorSpec.props.parse(out.props) as LoanCalculatorProps } : null;
};
const check = (name: string, options: Record<string, unknown>) => loanCalculatorSpec.sources.find((source) => source.tool === fixtureInput(name).tool)!.checkOptions!(fixtureInput(name), options);

describe("loan-calculator presenter", () => {
  test("never shown automatically: no default source", () => {
    expect(loanCalculatorSpec.sources.map((source) => source.tool)).toEqual(["bank_rates_get", "property_get"]);
    expect(loanCalculatorSpec.sources.every((source) => !source.default)).toBe(true);
  });

  test("bank_rates_get: the lowest rate (and that product's tenure), or the model's rate from the result", () => {
    expect(present("bank_rates_get.data")!.props).toEqual({ rate: 3.7, tenureYears: 35, subject: "Bank Islam — Bank Islam Home Financing-i", href: "/banking" });
    expect(present("bank_rates_get.data", { rate: 3.88, tenureYears: 30, downPaymentPct: 20 })!.props).toMatchObject({ rate: 3.88, tenureYears: 30, downPaymentPct: 20, subject: "Maybank — Maybank Home Loan" });
    // the upper end of a product's range counts too
    expect(present("bank_rates_get.data", { rate: 4.35 })!.props.rate).toBe(4.35);
    // table-only results (older replies): same rates, no tenure in the table
    expect(present("bank_rates_get")!.props).toEqual({ rate: 3.7, subject: "Bank Islam — Bank Islam Home Financing-i", href: "/banking" });
  });

  test("a rate or price not in the result is refused (→ the default component, ui_fallback)", () => {
    expect(check("bank_rates_get.data", { rate: 3.88 })).toBe(true);
    expect(check("bank_rates_get.data", { rate: 2.99 })).toBe(false);
    expect(check("bank_rates_get.data", { price: 600000 })).toBe(false);
    expect(check("property_get", { price: 598000 })).toBe(true);
    expect(check("property_get", { price: 600000 })).toBe(false);
    expect(check("property_get", { rate: 4 })).toBe(false);
    expect(loanCalculatorSpec.options!.safeParse({ tenureYears: 50 }).success).toBe(false);
    expect(loanCalculatorSpec.options!.safeParse({ monthly: 3000 }).success).toBe(false);

    const specs = specIndex([dataTableSpec, bankRatesSpec, loanCalculatorSpec]);
    const input = { ...fixtureInput("bank_rates_get.data"), language: "en" as const };
    const ok = presentStep(input, resolveView("bank_rates_get", "USER", { component: "loan-calculator", options: { rate: 3.88 } }, specs), [], specs);
    expect(ok?.spec.id).toBe("loan-calculator");
    const invented = presentStep(input, resolveView("bank_rates_get", "USER", { component: "loan-calculator", options: { rate: 2.99 } }, specs), [], specs);
    expect(invented?.spec.id).toBe("bank-rates");
    expect(invented?.uiFallback).toBe(true);
  });

  test("property_get: a sale listing's asking price; rentals and unknown shapes get no calculator", () => {
    const title = (fixtureInput("property_get").result!.data as { item: { title: string } }).item.title;
    expect(present("property_get")!.props).toEqual({ price: 598000, subject: title, href: "/property/sunway-velocity-two-direct-mall-link-2-bedrooms-20" });
    // compare: only the listing the model names by its price (never on its own, so a comparison stays a comparison); not a rental
    expect(present("property_get.compare")).toBeNull();
    expect(present("property_get.compare", { price: 598000 })!.props.price).toBe(598000);
    expect(present("property_get.compare", { price: 5600 })).toBeNull();
    const rental = fixtureInput("property_get");
    const data = rental.result!.data as { item: Record<string, unknown> };
    expect(present("property_get", {}, { result: { ...rental.result, data: { ...data, item: { ...data.item, listingType: "RENT" } } } })).toBeNull();
    expect(present("property_get", {}, { result: { summary: "" } })).toBeNull();
  });
});

describe("loan-calculator texts and maths", () => {
  test("fallback in en / zh / ms is the indicative monthly payment from the page's maths", () => {
    const props = present("bank_rates_get.data")!.props;
    const start = startValues(props);
    expect(start).toEqual({ ...DEFAULT_LOAN_INPUTS, rate: 3.7, tenure: 35 });
    const monthly = monthlyInstalment(start.price * 0.9, 3.7, 35);
    const rounded = Math.round(monthly).toLocaleString("en-MY");
    for (const lang of ["en", "zh", "ms"] as const) {
      const text = loanCalculatorSpec.fallback(props, lang);
      expect(text).toContain("3.70");
      expect(text).toContain(rounded);
      expect(text).toContain("Bank Islam — Bank Islam Home Financing-i");
    }
    expect(loanCalculatorSpec.fallback({}, "en")).toContain("RM 650,000");
  });

  test("replay within budget", () => {
    const replay = loanCalculatorSpec.replay(present("property_get")!.props, null);
    expect(replay.length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect(replay).toContain("price 598000");
  });

  test("loan maths (moved unchanged) and start values", () => {
    expect(monthlyInstalment(585000, 4, 35)).toBeCloseTo(2590.2, 0);
    expect(monthlyInstalment(0, 4, 35)).toBe(0);
    const schedule = yearlySchedule(585000, 4, 35);
    expect(schedule).toHaveLength(35);
    expect(schedule[34].balance).toBeLessThan(1);
    expect(loanStartValues({ downPct: 90, tenure: Number.NaN, price: -5 })).toEqual({ price: 0, downPct: 50, rate: 4, tenure: 35 });
  });
});

describe("loan-calculator view", () => {
  test("the site's calculator in the compact layout, prefilled, labelled in the dock language", () => {
    const props = present("bank_rates_get.data", { rate: 3.88 })!.props;
    const html = renderView(View, testBlock(loanCalculatorSpec, props));
    expect(html).toContain("@container rounded-lg border bg-card p-3");
    expect(html).toContain("3.88%");
    expect(html).toContain('href="/banking"');
    expect(html).toContain('id="blk_test-loan-price"');
    expect(html).toContain('value="650000"');
    const zh = renderView(View, testBlock(loanCalculatorSpec, present("property_get")!.props), { lang: "zh" });
    expect(zh).toContain("每月供款");
    expect(zh).toContain('value="598000"');
  });

  test("skeleton", () => {
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
