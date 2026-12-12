/**
 * Phase 3 block actions of existing components: record-list row actions, listing-cards rerun /
 * prompt / propose / navigate, market-trend metric + period, bank-rates saved tab / calculator.
 * Server actions only PREPARE changes (propose → write tool) or re-read (rerun → read tool).
 */
import { describe, expect, test } from "bun:test";
import { toolByName } from "@/lib/ai/tools/catalog";
import { recordListSpec, type RecordListProps } from "@/components/genui/blocks/record-list/spec";
import { View as RecordListView } from "@/components/genui/blocks/record-list/view";
import { rowActionsFor } from "@/components/genui/blocks/record-list/row-actions";
import { listingCardsSpec, type ListingCardsProps } from "@/components/genui/blocks/listing-cards/spec";
import { View as ListingView } from "@/components/genui/blocks/listing-cards/view";
import { marketTrendSpec, type MarketTrendProps } from "@/components/genui/blocks/market-trend/spec";
import { View as TrendView } from "@/components/genui/blocks/market-trend/view";
import { bankRatesSpec, type BankRatesProps } from "@/components/genui/blocks/bank-rates/spec";
import { View as RatesView } from "@/components/genui/blocks/bank-rates/view";
import type { AnyComponentSpec } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderView, testBlock } from "./fixtures/load";

const props = <P>(spec: AnyComponentSpec, name: string, over: Record<string, unknown> = {}) => presentFixture<P>(spec, { ...fixtureInput(name), ...over })!.props;

describe("server actions target the right kind of tool", () => {
  test("propose → write tools, rerun → read tools with known args, persisted state where promised", () => {
    for (const spec of [recordListSpec, listingCardsSpec, marketTrendSpec, bankRatesSpec] as AnyComponentSpec[]) {
      for (const action of Object.values(spec.actions)) {
        if (action.kind === "propose") expect(toolByName(action.tool)?.effect).toBe("write");
        if (action.kind === "rerun") {
          expect(toolByName(action.tool)?.effect).toBe("read");
          for (const arg of action.allowArgs) expect(toolByName(action.tool)!.argsHint).toContain(arg);
        }
      }
    }
    expect(recordListSpec.actions.cancelViewing).toEqual({ kind: "propose", tool: "viewing_cancel" });
    expect(listingCardsSpec.actions.editPrice).toEqual({ kind: "propose", tool: "property_update" });
    expect(marketTrendSpec.actions.metric).toEqual({ kind: "state", persist: true });
    for (const name of ["tab", "calculate", "inputs"]) expect(bankRatesSpec.actions[name]).toEqual({ kind: "state", persist: true });
  });

  test("state schemas accept what the views and the server write", () => {
    expect(recordListSpec.state!.safeParse({ proposed: { r1: "ap1" }, submitted: "ap1" }).success).toBe(true);
    expect(listingCardsSpec.state!.safeParse({ proposed: { "a-slug": "ap1" }, submitted: "ap1" }).success).toBe(true);
    expect(bankRatesSpec.state!.safeParse({ tab: "ISLAMIC", calc: "", inputs: { for: "p1", price: 650000, downPct: 10, rate: 3.7, tenure: 35 } }).success).toBe(true);
    expect(bankRatesSpec.state!.safeParse({ inputs: { for: "p1", price: -1, downPct: 10, rate: 3.7, tenure: 35 } }).success).toBe(false);
  });
});

describe("record-list row actions", () => {
  const row = (status: string) => ({ id: "r1", title: "Unit", status, when: "1 Dec 2026, 10:00 am" });

  test("who gets which action", () => {
    expect(rowActionsFor("viewing", row("SCHEDULED"), "USER").cancel).toBe(true);
    expect(rowActionsFor("viewing", row("COMPLETED"), "USER").cancel).toBe(false);
    expect(rowActionsFor("viewing", row("REQUESTED"), "AGENT")).toMatchObject({ cancel: false, answer: true });
    expect(rowActionsFor("enquiry", row("RESOLVED"), "USER").reply).toBe(false);
    expect(rowActionsFor("enquiry", row("NEW"), "USER").reply).toBe(true);
    expect(rowActionsFor("lead", row("NEW"), "USER").lead).toBe(false);
    expect(rowActionsFor("lead", row("NEW"), "AGENT").lead).toBe(true);
  });

  test("a member's scheduled viewing offers Cancel; a prepared row shows its card's status; read-only has no actions", () => {
    const viewings = props<RecordListProps>(recordListSpec, "appointments_list");
    const block = testBlock(recordListSpec, viewings);
    expect(renderView(RecordListView, block)).toContain("Cancel request");
    const sent = renderView(RecordListView, block, { state: { proposed: { [viewings.rows[0].id]: "ap1" } } });
    expect(sent).toContain("Prepared — confirm it on the card");
    expect(renderView(RecordListView, block, { readOnly: true })).not.toContain("Cancel request");
  });

  test("enquiries offer Reply; leads offer a status change for agents", () => {
    const enquiries = props<RecordListProps>(recordListSpec, "enquiries_list");
    expect(renderView(RecordListView, testBlock(recordListSpec, enquiries), { role: "ADMIN" })).toContain(">Reply<");
    const leads = props<RecordListProps>(recordListSpec, "leads_list");
    const html = renderView(RecordListView, testBlock(recordListSpec, leads), { role: "AGENT" });
    expect(html).toContain("<select");
    expect(html).toContain("Review change");
  });
});

describe("listing-cards actions", () => {
  test("the call's sort is kept (for the sort control)", () => {
    expect(props<ListingCardsProps>(listingCardsSpec, "property_search").sort).toBe("PRICE_ASC");
  });

  test("members get sort, compare, booking and enquiry links; no 'more' when everything is shown", () => {
    const search = props<ListingCardsProps>(listingCardsSpec, "property_search");
    const html = renderView(ListingView, testBlock(listingCardsSpec, search));
    expect(html).toContain("Compare these");
    expect(html).toContain("Book a viewing");
    expect(html).toContain("Enquire");
    expect(html).toContain('<option value="PRICE_ASC" selected="">');
    expect(html).not.toContain("Show 8 more");
    expect(renderView(ListingView, testBlock(listingCardsSpec, search), { readOnly: true })).not.toContain("Compare these");
  });

  test("an agent's own listings offer more cards, agent sorts and Edit price; a prepared card says sent", () => {
    const mine = props<ListingCardsProps>(listingCardsSpec, "my_listings");
    const block = testBlock(listingCardsSpec, mine);
    const html = renderView(ListingView, block, { role: "AGENT" });
    expect(html).toContain("Show 8 more");
    expect(html).toContain("Most enquiries");
    expect(html).toContain("Edit price…");
    expect(html).not.toContain("Book a viewing");
    expect(renderView(ListingView, block, { role: "AGENT", state: { proposed: { [mine.items[0].slug]: "ap1" } } })).toContain("Prepared — confirm it on the card");
  });
});

describe("market-trend and bank-rates controls", () => {
  test("a single-series trend offers 6 / 12 / 24 months; a merged chart does not", () => {
    const single = props<MarketTrendProps>(marketTrendSpec, "market_stats_get.area-trend");
    expect(single.series).toHaveLength(1);
    const html = renderView(TrendView, testBlock(marketTrendSpec, single));
    for (const months of [6, 12, 24]) expect(html).toContain(`${months} mo`);
    const several = props<MarketTrendProps>(marketTrendSpec, "market_stats_get.trend");
    expect(several.series.length).toBeGreaterThan(1);
    expect(renderView(TrendView, testBlock(marketTrendSpec, several))).not.toContain("12 mo<");
    expect(renderView(TrendView, testBlock(marketTrendSpec, single), { state: { metric: "volume" } })).toContain('aria-pressed="true"');
  });

  test("bank-rates reopens the saved tab, calculator and its inputs", () => {
    const rates = props<BankRatesProps>(bankRatesSpec, "bank_rates_get.data");
    const item = rates.items[0];
    const key = item.id ?? `${item.bank}|${item.product}`;
    const html = renderView(RatesView, testBlock(bankRatesSpec, rates), { state: { calc: key, inputs: { for: key, price: 480000, downPct: 20, rate: item.rateFrom, tenure: 30 } } });
    expect(html).toContain('value="480000"');
    expect(renderView(RatesView, testBlock(bankRatesSpec, rates), { state: { calc: "" } })).not.toContain('value="480000"');
  });
});
