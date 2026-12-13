/**
 * UI fixes of the GenUI QA pass (A:\rq-work\qa-genui\REPORT.md): the live status line of a block's
 * prepared change (G1/G9), result paths as buttons (G4), chart ticks / heading / merged title
 * (G5/G6), "Compare these" names (G7), enum codes on the card (G9).
 */
import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { SessionProvider } from "@/lib/auth/client/use-session";
import { DockProvider } from "@/components/chat/dock-context";
import { ActionChanges } from "@/components/chat/action-card/action-changes";
import { ResultText, readableResult, resultPieces } from "@/components/chat/result-text";
import { ProposalNote, proposalClosed } from "@/components/genui/proposal-note";
import { actionFormSpec, type ActionFormProps } from "@/components/genui/blocks/action-form/spec";
import { View as ActionFormView } from "@/components/genui/blocks/action-form/view";
import { comparePayload } from "@/components/genui/blocks/listing-cards/card-actions";
import { listingCardsSpec, shortListingTitle, type ListingCardItem } from "@/components/genui/blocks/listing-cards/spec";
import { marketTrendSpec, trendAxisFormatter, trendHeading, type MarketTrendProps } from "@/components/genui/blocks/market-trend/spec";
import type { ActionState } from "@/lib/ai/assistants/types";
import { dockContextStub } from "./fixtures/render-context";
import { fixtureInput, presentFixture, testBlock } from "./fixtures/load";

/** `node` inside the dock context with these card states. */
function withStatuses(node: ReactElement, states: Record<string, ActionState>, lang: "en" | "zh" | "ms" = "en"): string {
  const stub = dockContextStub(lang);
  const statuses = Object.fromEntries(Object.entries(states).map(([id, state]) => [id, { id, state, outcome: null, decidedBy: null, decidedAt: null, note: null }]));
  return renderToString(
    <SessionProvider session={{ data: null, status: "unauthenticated" }}>
      <DockProvider value={{ ...stub, actions: { ...stub.actions, statuses } }}>{node}</DockProvider>
    </SessionProvider>,
  );
}

describe("prepared change: the card's live status (G1, G9)", () => {
  test("each card state has its own line; no stale 'sent for review' once decided", () => {
    const line = (state: ActionState) => withStatuses(<ProposalNote approvalId="ap1" lang="en" />, { ap1: state });
    expect(line("PROPOSED")).toContain("Prepared — confirm it on the card in this chat.");
    expect(line("PENDING")).toContain("Submitted — waiting for approval");
    expect(line("APPROVED")).toContain("Done — the result is on the card in this chat.");
    expect(line("REJECTED")).toContain("Denied");
    expect(line("FAILED")).toContain("be applied");
    for (const state of ["APPROVED", "REJECTED", "FAILED"] as const) expect(line(state)).not.toContain("confirm it");
    expect(withStatuses(<ProposalNote approvalId="ap1" lang="zh" />, { ap1: "APPROVED" })).toContain("已完成");
  });

  test("a cancelled / expired card brings the form back", () => {
    expect(proposalClosed("CANCELLED")).toBe(true);
    expect(proposalClosed("EXPIRED")).toBe(true);
    expect(proposalClosed("APPROVED")).toBe(false);
    const props = presentFixture<ActionFormProps>(actionFormSpec, { ...fixtureInput("ui_show.action-form"), role: "USER" })!.props;
    const render = (state: ActionState) => withStatuses(createElement(ActionFormView, { block: testBlock(actionFormSpec, props) as any, props, state: { submitted: "ap1" }, lang: "en", role: "USER", expanded: false, readOnly: false, onAction: async () => ({ ok: true as const }) }), { ap1: state });
    expect(render("CANCELLED")).toContain("Review change");
    expect(render("APPROVED")).toContain("Done — the result is on the card");
    expect(render("APPROVED")).not.toContain("Review change");
  });
});

describe("result text with clickable paths (G4)", () => {
  const outcome = "Export system logs: 252 log row(s) match (all levels, last 1 day(s)). Admin-only CSV download (sign-in required; the download is recorded in the audit log): /api/admin/logs?format=csv&days=1";

  test("same-site paths are cut out; trailing punctuation stays text", () => {
    const pieces = resultPieces(`${outcome}.`);
    expect(pieces.filter((piece) => piece.kind === "path")).toEqual([{ kind: "path", path: "/api/admin/logs?format=csv&days=1" }]);
    expect(pieces[pieces.length - 1]).toEqual({ kind: "text", text: "." });
    expect(resultPieces("RM 900/month and 1/2 of it").every((piece) => piece.kind === "text")).toBe(true);
  });

  test("an API file route is a Download button; a page path a named link; without links plain text", () => {
    const html = withStatuses(<ResultText text={outcome} />, {});
    expect(html).toContain('href="/api/admin/logs?format=csv&amp;days=1"');
    expect(html).toContain("download");
    expect(html).toContain("Download CSV");
    expect(withStatuses(<ResultText text="Updated: /admin/properties" />, {})).toContain("Open<!-- -->: <!-- -->");
    expect(withStatuses(<ResultText text={outcome} links={false} />, {})).not.toContain("<a ");
  });

  test("readable result: no empty brackets after a stripped id, alert conditions in words", () => {
    expect(readableResult("Workflow started in the background (run cmx2s24a80033rjhay3xfvzb1).")).toBe("Workflow started in the background.");
    expect(readableResult("Price alert created: Mont Kiara BELOW RM 900,000 (active).")).toContain("Mont Kiara below RM 900,000");
  });

  test("the card's change table shows enum codes as labels", () => {
    const html = renderToString(<ActionChanges changes={[{ field: "status", label: "Status", before: "REQUESTED", after: "SCHEDULED" }, { field: "area", label: "Area", before: null, after: "KLCC" }]} />);
    expect(html).toContain("Requested");
    expect(html).toContain("Scheduled");
    expect(html).not.toContain("SCHEDULED");
    expect(html).toContain("KLCC");
  });
});

describe("market-trend: ticks, heading, merged title (G5, G6)", () => {
  test("price ticks close together stay distinct (1.05m / 1.10m, never five 1.1m)", () => {
    const format = trendAxisFormatter("price", [1_040_000, 1_120_000]);
    const ticks = [1_050_000, 1_070_000, 1_090_000, 1_110_000].map(format);
    expect(new Set(ticks).size).toBe(4);
    expect(format(1_050_000)).toBe("1.05m");
    expect(trendAxisFormatter("price", [400_000, 900_000])(650_000)).toBe("650k");
    expect(trendAxisFormatter("price", [1_000_000, 3_000_000])(2_000_000)).toBe("2.0m");
    expect(trendAxisFormatter("psf", [700, 900])(812.4)).toBe("812");
  });

  const props: MarketTrendProps = { series: [{ scope: "AREA", scopeValue: "klcc", name: "KLCC", points: [{ period: "2026-10", medianPrice: 1, medianPsf: 1, volume: 1 }, { period: "2026-11", medianPrice: 2, medianPsf: 2, volume: 2 }] }], metric: "psf", months: 12, title: "KLCC — median PSF, last 12 months" };

  test("the heading does not repeat what the title already says; a stale metric title gives way", () => {
    expect(trendHeading(props, "psf", "en")).toBe("KLCC — median PSF, last 12 months");
    expect(trendHeading(props, "price", "en")).toBe("KLCC · Median price trend · last 12 months");
    expect(trendHeading({ ...props, title: undefined }, "psf", "en")).toBe("Median psf trend · last 12 months");
  });

  test("a merge that adds series drops the one-series title", () => {
    const other = { ...props, title: undefined, series: [{ ...props.series[0], scopeValue: "mont-kiara", name: "Mont Kiara" }] };
    expect(marketTrendSpec.merge!(props, other).title).toBeUndefined();
    expect(marketTrendSpec.merge!(props, props).title).toBe(props.title);
    expect(marketTrendSpec.whenToUse).not.toContain("view.into");
  });
});

describe("listing-cards: Compare these names the listings (G7)", () => {
  test("short titles in the message, slugs kept for the platform note", () => {
    expect(shortListingTitle("Sunway Velocity Two — Direct Mall Link 2 Bedrooms")).toBe("Sunway Velocity Two");
    const items = [
      { slug: "a-1", title: "Sunway Velocity Two — Direct Mall Link" },
      { slug: "b-2", title: "The Troika — Sky Loft" },
      { slug: "c-3", title: "The Troika — Garden Unit" },
    ] as ListingCardItem[];
    expect(comparePayload(items)).toEqual({ slugs: ["a-1", "b-2", "c-3"], names: ["Sunway Velocity Two", "The Troika — Sky Loft", "The Troika — Garden Unit"] });
    const template = (listingCardsSpec.actions.compare as { template: Record<string, string> }).template.en;
    expect(template).toBe("Compare these listings: {names}");
  });
});
