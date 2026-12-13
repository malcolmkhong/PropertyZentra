/**
 * UI fixes of the real-case QA (A:\rq-work\REALCASE-FIX-BRIEF.md item 16 + the dock side of item 5):
 * action-specific card titles, the action-form listing picker, labels instead of codes in tables,
 * and empty look-ups hidden once a later block of the reply found something.
 */
import { describe, expect, test } from "bun:test";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { SessionProvider } from "@/lib/auth/client/use-session";
import { DockProvider } from "@/components/chat/dock-context";
import { ActionCards } from "@/components/chat/action-card";
import { actionCardTitle } from "@/components/chat/action-card/action-title";
import { actionCardSpec } from "@/components/genui/blocks/action-card/spec";
import { ToolForm } from "@/components/genui/blocks/action-form/form";
import { conversationListings } from "@/components/genui/blocks/action-form/listing-choices";
import { formValues } from "@/components/genui/blocks/action-form/spec";
import { cellLabel, dataTableSpec } from "@/components/genui/blocks/data-table/spec";
import { listingCardsSpec } from "@/components/genui/blocks/listing-cards/spec";
import { visibleBlocks } from "@/components/genui/message-blocks";
import type { ActionProposal } from "@/lib/ai/assistants/types";
import type { UiBlock } from "@/lib/genui/types";
import { dockContextStub } from "./fixtures/render-context";
import { fixtureInput, presentFixture, testBlock } from "./fixtures/load";

const proposal = (over: Partial<ActionProposal>): ActionProposal => ({
  approvalId: "ap1", state: "PROPOSED", tool: "alert_write", title: "Create / pause my alerts", needsApproval: false,
  preview: { target: { label: "New price alert", href: "/account/alerts" }, changes: [], notes: [] }, createdAt: "2026-12-08T00:00:00Z", ...over,
});
const changes = (...rows: [string, string | null, string | null][]) => ({ target: { label: "Your price alert" }, changes: rows.map(([field, before, after]) => ({ field, label: field, before, after })), notes: [] });

function inDock(node: ReactElement, blocks: Record<string, UiBlock> = {}): string {
  return renderToString(
    <SessionProvider session={{ data: null, status: "unauthenticated" }}>
      <DockProvider value={{ ...dockContextStub("en"), blocks }}>{node}</DockProvider>
    </SessionProvider>,
  );
}

describe("confirmation card titles (I8)", () => {
  test("a price alert card names what it does, in the dock language", () => {
    const create = proposal({ preview: changes(["area", null, "Bangsar"], ["targetPrice", null, "RM 800,000"], ["condition", null, "Below"]) });
    expect(actionCardTitle(create, "en")).toBe("Create price alert");
    expect(actionCardTitle(create, "zh")).toBe("创建价格提醒");
    expect(actionCardTitle(proposal({ preview: changes(["active", "Yes", "No"]) }), "en")).toBe("Pause price alert");
    expect(actionCardTitle(proposal({ preview: changes(["active", "No", "Yes"]) }), "ms")).toBe("Sambung amaran harga");
    expect(actionCardTitle(proposal({ preview: changes(["targetPrice", "RM 700,000", "RM 650,000"]) }), "en")).toBe("Change alert target price");
  });

  test("create / update tools: create when nothing existed, else update; other titles unchanged", () => {
    expect(actionCardTitle(proposal({ tool: "lead_write", title: "Create / update lead", preview: changes(["name", null, "Ravi"]) }), "en")).toBe("Create lead");
    expect(actionCardTitle(proposal({ tool: "lead_write", title: "Create / update lead", preview: changes(["status", "New", "Contacted"]) }), "en")).toBe("Update lead");
    expect(actionCardTitle(proposal({ tool: "property_update", title: "Update listing" }), "en")).toBe("Update listing");
  });

  test("the card, its fallback and replay use it; the permission label is gone", () => {
    const card = proposal({ preview: changes(["area", null, "Bangsar"], ["condition", null, "Below"]) });
    const html = inDock(<ActionCards proposals={[card]} />);
    expect(html).toContain("Create price alert");
    expect(html).not.toContain("Create / pause");
    expect(actionCardSpec.fallback({ proposal: card }, "en")).toStartWith("Prepared change: Create price alert");
    expect(actionCardSpec.replay({ proposal: card })).toContain('"Create price alert"');
  });
});

describe("action-form listing field (I8)", () => {
  const search = presentFixture<never>(listingCardsSpec, fixtureInput("property_search"))!.props as { items: { slug: string; title: string }[] };
  const cards = testBlock(listingCardsSpec, search as never, { id: "blk_cards" });

  test("the conversation's listings, each once, from cards / details / comparisons", () => {
    const listings = conversationListings({ blk_cards: cards, blk_again: { ...cards, id: "blk_again", seq: 1 } });
    expect(listings.map((listing) => listing.slug)).toEqual(search.items.map((item) => item.slug));
    expect(conversationListings({ x: { ...cards, status: "empty" } })).toEqual([]);
  });

  test("the alert form offers those listings by name (never 'id or slug')", () => {
    const html = inDock(<ToolForm tool="alert_write" initial={{}} lang="en" onSubmit={async () => ({ ok: true as const })} />, { blk_cards: cards });
    expect(html).not.toContain("id or slug");
    expect(html).toContain(">Listing<");
    expect(html).toContain(`value="${search.items[0].slug}"`);
    expect(html).toContain(`>${search.items[0].title.replace(/&/g, "&amp;")}<`);
    expect(html).toContain("No specific listing");
    expect(html).toContain("Another listing…");
  });

  test("no listings in the chat → a name or link box; a pasted link is sent as the slug", () => {
    const html = inDock(<ToolForm tool="alert_write" initial={{}} lang="en" onSubmit={async () => ({ ok: true as const })} />);
    expect(html).toContain('placeholder="Listing name or link"');
    expect(formValues("alert_write", { property: "https://propertyzentra.my/property/binjai-8-compact-20?ref=chat", targetPrice: "700000" })).toEqual({ property: "binjai-8-compact-20", targetPrice: 700000 });
    expect(formValues("alert_write", { property: "Binjai 8 Compact" }).property).toBe("Binjai 8 Compact");
  });
});

describe("labels instead of codes in tables (R7)", () => {
  test("whole-cell codes become labels; names, abbreviations and numbers stay", () => {
    expect(["BELOW", "ABOVE", "active", "paused", "SEMI_DETACHED", "KLCC", "Mont Kiara", 700000].map(cellLabel)).toEqual(["Below", "Above", "Active", "Paused", "Semi-Detached", "KLCC", "Mont Kiara", 700000]);
    expect(cellLabel("constructor")).toBe("constructor");
  });

  test("an alerts table shows them as labels", () => {
    const input = { ...fixtureInput("logs_export"), tool: "alerts_list", result: { summary: "2 alerts", table: { columns: ["Alert on", "Condition", "Target", "Status"], rows: [["Mont Kiara", "BELOW", "RM 700,000", "active"], ["Bangsar", "ABOVE", "RM 1,200,000", "paused"]] } } };
    const props = dataTableSpec.sources[0].present(input as never, {})!.props;
    expect(props.rows).toEqual([["Mont Kiara", "Below", "RM 700,000", "Active"], ["Bangsar", "Above", "RM 1,200,000", "Paused"]]);
  });
});

describe("empty look-ups in a reply (item 5, dock side)", () => {
  const block = (alias: string, seq: number, component: string, status: UiBlock["status"]): UiBlock => ({ id: alias, alias, component, version: 1, rev: 1, seq, status, owner: { kind: "turn", step: seq }, props: {}, fallback: "" });

  test("an empty block goes once a later block found something; alone it stays (its 'Nothing found')", () => {
    const shown = visibleBlocks([block("b1", 0, "listing-cards", "empty"), block("b2", 1, "listing-cards", "ready"), block("b3", 2, "follow-ups", "ready")], new Set());
    expect(shown.map((one) => one.alias)).toEqual(["b2", "b3"]);
    expect(visibleBlocks([block("b1", 0, "listing-cards", "empty"), block("b2", 1, "follow-ups", "ready")], new Set()).map((one) => one.alias)).toEqual(["b1", "b2"]);
    expect(visibleBlocks([block("b1", 0, "listing-cards", "ready"), block("b2", 1, "map-markers", "empty")], new Set()).map((one) => one.alias)).toEqual(["b1", "b2"]);
    expect(visibleBlocks([block("b1", 0, "listing-cards", "empty"), block("b2", 1, "listing-cards", "loading")], new Set()).map((one) => one.alias)).toEqual(["b1", "b2"]);
  });
});
