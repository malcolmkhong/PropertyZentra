/// <reference types="bun-types" />
/**
 * Engine fixes from the real-case QA (A:\rq-work\REALCASE-FIX-BRIEF.md items 1–10): invented cards,
 * answers never replaced by status reports, protocol JSON in the answer, repeated look-ups, empty /
 * identical blocks, skeleton component swaps, clarifying questions, later promises, superlatives,
 * chips and the reply language of mixed messages.
 */
import { describe, expect, test } from "bun:test";
import { answerViews } from "@/lib/ai/chat-protocol";
import { claimSentences, isDanglingEnding, promisesLaterAction, unbackedClaims, withoutClaimSentences } from "@/lib/ai/chat-guards";
import { wrongSuperlatives } from "@/lib/ai/chat-facts";
import { sameResultKey, withoutAskMarker, withoutMissingBlockRefs } from "@/lib/ai/chat-blocks";
import { detectMessageLanguage } from "@/lib/ai/chat-language";
import type { ChatToolRecord } from "@/lib/ai/chat-engine";
import type { GateDecision, GateInput } from "@/lib/ai/tools/gate";
import { blockEvents, call, executed, gateStub, listings, runTurn } from "./fixtures/engine-stubs";

const read = (tool: string): ChatToolRecord => ({ tool, title: tool, summary: "3 listings" });

describe("1 invented cards", () => {
  const claim = "Two of the three are ready for your review in the cards below — Binjai 8: RM 760,000 → RM 740,000.";
  test("a review-card claim with only look-ups is unbacked; a card of this turn or an open earlier card backs it", () => {
    expect(unbackedClaims(claim, [read("property_search")])).toEqual(["a review card"]);
    expect(unbackedClaims("Sila semak dan sahkan dalam kad di atas.", [read("property_search")])).toEqual(["a review card"]);
    expect(unbackedClaims("请在上方卡片中确认这两项修改。", [read("property_search")])).toEqual(["a review card"]);
    expect(unbackedClaims(claim, [read("property_search")], { openCards: true })).toEqual([]);
    const card: ChatToolRecord = { tool: "property_update", title: "Update listing", approvalId: "a1", action: { approvalId: "a1", state: "PROPOSED", tool: "property_update", title: "Update listing", needsApproval: false, preview: { changes: [], notes: [] }, createdAt: "2026-12-08T00:00:00Z" } };
    expect(unbackedClaims(claim, [read("property_search"), card])).toEqual([]);
    // a card that does not exist cannot be confirmed or "not yet submitted" either (qa-admin N3)
    expect(unbackedClaims("Nothing changes until you confirm it in the card.", [read("property_search")])).toEqual(["a review card"]);
    expect(unbackedClaims("Still ready for your review (not yet submitted): Binjai 8, Troika.", [read("property_search")])).toEqual(["a review card"]);
    expect(unbackedClaims("I have not prepared any card yet.", [read("property_search")])).toEqual([]);
  });

  test("engine: the invented card is sent back once with the sentence quoted; a second one is taken out and the answer kept", async () => {
    const answer = `Binjai 8 is listed at RM 760,000 and The Troika at RM 1,680,000 in the cards below.\n\n${claim}`;
    const { result, calls } = await runTurn([call("property_search", { query: "Binjai" }), answer, answer], [listings("a")], { userMessage: "price updates: Binjai 8 to 740k" });
    expect(result.checks).toEqual(expect.arrayContaining(["honesty_nudge", "honesty_trimmed"]));
    expect(calls[2].messages?.at(-1)?.content).toContain("There is NO card");
    expect(result.text).toContain("Binjai 8 is listed at RM 760,000");
    expect(result.text).not.toContain("ready for your review");
    expect(result.text).toContain("nothing was changed or prepared");
  });
});

describe("2 answers are never replaced by a status report", () => {
  test("claim sentences are removed, the figures stay; nothing left → null", () => {
    const text = "Shah Alam is the cheapest area (RM 354,000 median).\n\n- **Monthly:** about RM 1,990 at 3.70 %.\n- I set both calculators to 10% down over 35 years.";
    expect(claimSentences(text)).toEqual(["- I set both calculators to 10% down over 35 years."]);
    expect(withoutClaimSentences(text)).toBe("Shah Alam is the cheapest area (RM 354,000 median).\n\n- **Monthly:** about RM 1,990 at 3.70 %.");
    expect(withoutClaimSentences("I have updated the price.")).toBeNull();
  });

  test("wrap-up (step limit): the answer is asked for and kept", async () => {
    const steps = Array.from({ length: 6 }, (_, k) => call("property_search", { area: `A${k}` }));
    const { result, calls } = await runTurn([...steps, "Shah Alam is cheapest: about RM 1,990 a month."], () => Promise.resolve(listings("a")), { userMessage: "cheapest area in Selangor and the monthly loan?" });
    expect(result.checks).toContain("wrap_up");
    expect(calls.at(-1)?.messages?.at(-1)?.content).toContain("write your answer to the user's question");
    expect(result.text).toContain("RM 1,990");
  });
});

describe("3 protocol JSON in the answer", () => {
  test("view objects are taken out of the text; a tool call object is not a view", () => {
    const { text, views } = answerViews('Adjust it in the calculator below.\n\n{"component":"loan-calculator","options":{"rate":3.7,"tenureYears":35}}');
    expect(text).toBe("Adjust it in the calculator below.");
    expect(views).toEqual([{ component: "loan-calculator", options: { rate: 3.7, tenureYears: 35 } }]);
    expect(answerViews('{"tool":"ui_show","args":{"component":"follow-ups"}}').views).toEqual([]);
    expect(answerViews('```json\n{"view":{"component":"data-table"}}\n```\nDone.').text).toBe("Done.");
  });

  test("engine: the JSON becomes the block it asks for, never answer text", async () => {
    const table = executed({ summary: "rates", table: { columns: ["Bank", "Rate"], rows: [["A", 3.7]] } });
    const { result } = await runTurn([call("market_stats_get", { scopeValue: "A" }, "none"), 'Rates are in the table below.\n{"component":"data-table","options":{"title":"Rates"}}'], [table]);
    expect(result.text).toBe("Rates are in the table below.");
    expect(result.blocks.map((b) => b.component)).toEqual(["data-table"]);
    expect(result.checks).toContain("answer_view");
  });

  test('"the calculator below" without a calculator is taken out', () => {
    expect(withoutMissingBlockRefs("About RM 1,990 a month. You can adjust the rate in the calculator below.", [{ component: "listing-cards" }])).toBe("About RM 1,990 a month.");
    expect(withoutMissingBlockRefs("Adjust it in the calculator below.", [{ component: "loan-calculator" }])).toBe("Adjust it in the calculator below.");
  });
});

describe("4–5 repeated look-ups, identical and empty blocks", () => {
  test("the same tool + args twice in one message runs once and makes one block", async () => {
    let runs = 0;
    const runTool = async (input: GateInput): Promise<GateDecision> => { runs++; return gateStub(input, listings("a", "b")); };
    const { result, calls } = await runTurn([call("property_search", { maxPrice: 500000 }), call("property_search", { maxPrice: 500000 }), "Eight homes under RM 500,000."], runTool);
    expect(runs).toBe(1);
    expect(result.blocks).toHaveLength(1);
    expect(result.checks).toContain("repeat_reused");
    expect(calls[2].messages?.at(-1)?.content).toContain("Same look-up as step 1");
  });

  test("a re-search with the same rows gets no second block; an empty result is hidden once a later step found results", async () => {
    const empty = executed({ summary: "No listings found.", data: { items: [] } });
    const { result, events } = await runTurn([call("property_search", { area: "PJ", max: 650000 }), call("property_search", { area: "Subang", max: 650000 }), call("property_search", { area: "Subang", max: 700000 }), "Casa Tropicana fits."], [empty, listings("casa"), listings("casa")]);
    expect(result.blocks.map((b) => b.component)).toEqual(["test-cards"]);
    expect(blockEvents(events).filter((e) => e.type === "block_end" && e.block.status === "error")).toHaveLength(2);
  });

  test("after 3 look-ups that found nothing the model is told to stop guessing", async () => {
    const empty = executed({ summary: "No listings found.", data: { items: [] } });
    const { calls } = await runTurn([call("property_search", { q: "a" }), call("property_search", { q: "b" }), call("property_search", { q: "c" }), "Which listing do you mean?"], [empty, empty, empty]);
    expect(calls[3].messages?.at(-1)?.content).toContain("3 look-ups in this message found nothing");
  });

  test("a component without a skeleton shape shows no skeleton: the final component is the only event (never a swap or an error)", async () => {
    const tableOnly = executed({ summary: "latest", table: { columns: ["Area", "Median"], rows: [["MK", 720000]] } });
    const { result, events } = await runTurn([call("market_stats_get", { scopeValue: "MK" }), "Latest values below."], async (input) => gateStub(input, tableOnly));
    const ends = blockEvents(events).filter((e) => e.type === "block_end").map((e) => (e.type === "block_end" ? `${e.block.component}:${e.block.status}` : ""));
    expect(ends).toEqual(["data-table:ready"]);
    expect(blockEvents(events).some((e) => e.type === "block_start")).toBe(false);
    expect(result.blocks.map((b) => b.component)).toEqual(["data-table"]);
  });
});

describe("7, 9 announcements, questions and promises", () => {
  test("an answer that asks the user is never an announcement", () => {
    expect(isDanglingEnding("Which listing or project do you mean? I'll check it then.")).toBe(false);
    expect(isDanglingEnding("I'll pull the figures for both areas.")).toBe(true);
    expect(isDanglingEnding("The CSV is at /api/admin/logs?format=csv. Let me check the rows.")).toBe(true);
  });

  test("promises to act after this message are caught", () => {
    expect(promisesLaterAction("Once it's resumed, I'll start the run.")).toBe(true);
    expect(promisesLaterAction("I'll start the run as soon as you approve the resume.")).toBe(true);
    expect(promisesLaterAction("Once approved, ask me to start the run.")).toBe(false);
  });
});

describe("8 superlatives against the blocks", () => {
  const areas = { component: "area-compare", props: { rows: [{ name: "KLCC", price: 1233000, psf: 1120 }, { name: "Mont Kiara", price: 718000, psf: 780 }, { name: "Cheras", price: 450000, psf: 420 }] } };
  const cards = { component: "listing-cards", props: { items: [{ title: "Shaftsbury Residences — Studio", priceValue: 315000, psf: 600, listingType: "SALE" }, { title: "Metro Emerald Kajang 2 — Corner", priceValue: 330000, psf: 300, listingType: "SALE" }] } };
  test("wrong ones are named with the right item; right ones pass", () => {
    expect(wrongSuperlatives("Mont Kiara — busiest, and the most expensive of the eight.", [areas])).toEqual(['"Mont Kiara" is not the highest price in the block on screen: KLCC (RM 1,233,000) is.']);
    expect(wrongSuperlatives("Metro Emerald Kajang 2 is the lowest asking price at RM 330,000.", [cards])).toHaveLength(1);
    expect(wrongSuperlatives("KLCC is the most expensive; Cheras the cheapest.", [areas])).toEqual([]);
    expect(wrongSuperlatives("KLCC is the most expensive.", [areas])).toEqual([]);
    expect(wrongSuperlatives("Mont Kiara has the highest yield.", [areas])).toEqual([]);
  });
});

describe("10 chips and language", () => {
  test("chips that ask the user are dropped", () => {
    expect(withoutAskMarker("Done.\n[[ask: Is RM 6,500 gross or net? | Do you have a car loan? | Show condos under RM 600k]]").chips).toEqual(["Show condos under RM 600k"]);
  });
  test("a Malay-led mixed message is Malay", () => {
    expect(detectMessageLanguage("Ada condo bawah RM600k dekat Cheras? show me the list with harga and size")).toBe("ms");
    expect(detectMessageLanguage("Show me the list of condos in Cheras with harga and size")).toBe("en");
  });
});

describe("re-check 2026-12-08", () => {
  test("an [[ask: …]] marker with brackets inside is parsed; placeholder chips are dropped", () => {
    const { text, chips } = withoutAskMarker("Done.\n\n[[ask: The penthouse is at [project name] | Show KLCC condos | Compare Binjai 8 and Troika]]");
    expect(text).toBe("Done.");
    expect(chips).toEqual(["Show KLCC condos", "Compare Binjai 8 and Troika"]);
  });

  test("the same rows in another order are the same result", () => {
    const a = { items: [{ slug: "a" }, { slug: "b" }], sort: "ENQUIRIES", total: 2 };
    expect(sameResultKey(a)).toBe(sameResultKey({ items: [{ slug: "b" }, { slug: "a" }], sort: "PRICE_ASC", total: 2 }));
    expect(sameResultKey(a)).not.toBe(sameResultKey({ items: [{ slug: "a" }], total: 1 }));
  });

  test("an empty result goes as soon as a later step finds results — before the answer, never after it", async () => {
    const empty = executed({ summary: "No listings found.", data: { items: [] } });
    const { events } = await runTurn([call("property_search", { area: "Subang", bedrooms: 3 }), call("property_search", { area: "Subang" }), "One home fits."], [empty, listings("casa")]);
    const log = blockEvents(events).map((e) => (e.type === "block_patch" ? e.type : `${e.block.alias}:${e.block.status}`));
    expect(log.slice(-2)).toEqual(["b2:ready", "b1:error"]);
    expect(events.findIndex((e) => e.type === "block_end" && e.block.status === "error")).toBeLessThan(events.findLastIndex((e) => e.type === "thinking"));
  });

  test("another call with exactly the same result is told in one line", async () => {
    const { calls, result } = await runTurn([call("property_search", { query: "Cheras" }), call("property_search", { area: "Cheras" }), "Two condos."], [listings("a", "b"), listings("a", "b")]);
    expect(calls[2].messages?.at(-1)?.content).toContain("Exactly the same result as step 1");
    expect(result.blocks).toHaveLength(1);
  });
});
describe("re-check 2: data components on request, superlatives across blocks", () => {
  test("ui_show of a data component is shown from a result of this message", async () => {
    const series = executed({ summary: "trend", data: { series: [{ name: "KLCC", points: [1, 2] }] } });
    const { result } = await runTurn([call("market_stats_get", { scopeValue: "A" }, "none"), call("ui_show", { component: "test-chart" }), "The trend is below."], [series]);
    expect(result.tools[1]).toMatchObject({ tool: "ui_show" });
    expect(result.tools[1].error).toBeUndefined();
    expect(result.blocks.map((b) => b.component)).toEqual(["test-chart"]);
    expect(result.checks).not.toContain("ui_fallback");
  });

  test("a superlative that is right for one block is not corrected by another (listing vs area)", () => {
    const areas = { component: "area-compare", props: { rows: [{ name: "Setapak", price: 500000, psf: 500 }, { name: "Cheras", price: 450000, psf: 420 }] } };
    const cards = { component: "listing-cards", props: { items: [{ title: "Setapak Danau Kota — Lake View", priceValue: 360000, psf: 383, listingType: "SALE" }, { title: "Skyvillage Cheras — Value", priceValue: 445000, psf: 400, listingType: "SALE" }] } };
    expect(wrongSuperlatives("Cheapest: Setapak Danau Kota (Setapak, 3 bedrooms, RM360,000).", [cards, areas])).toEqual([]);
  });
});