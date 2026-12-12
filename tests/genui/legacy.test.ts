/**
 * Legacy adapter (src/lib/genui/legacy.ts, GENUI-DESIGN.md §5.4): old replies show the same
 * photos, featured listing and tables as before GenUI, in the same order.
 */
import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { legacyBlocks, legacyListingMedia, LISTING_CARDS_COMPONENT, MEDIA_GALLERY_COMPONENT, type LegacyListingCard, type LegacyReplyMeta, type LegacyToolRecord } from "@/lib/genui/legacy";
import { specIndex } from "@/lib/genui/present";
import { DATA_TABLE_COMPONENT, defineComponent } from "@/lib/genui/types";

const card = (slug: string, title: string): LegacyListingCard => ({ title, price: "RM 1,200,000", city: "Kuala Lumpur", bedrooms: 3, bathrooms: 2, propertyType: "CONDOMINIUM", slug });
const search = (...items: LegacyListingCard[]): LegacyToolRecord => ({ tool: "property_search", output: { kind: "property_cards", items }, images: items.map((item) => ({ url: `/img/${item.slug}.webp`, alt: item.title })) });
const rates: LegacyToolRecord = { tool: "bank_rates_get", table: { columns: ["Bank", "Rate"], rows: [["HSBC", "3.70%"], ["Maybank", "3.85%"]] } };
const emptyTable: LegacyToolRecord = { tool: "leads_list", table: { columns: ["Name"], rows: [] } };
const upload: LegacyToolRecord = { tool: "media_upload", images: [{ url: "/uploads/x.webp", alt: "Uploaded photo" }] };

const first = search(card("a", "Alpha Residence"), card("b", "Beta Tower"));
const last = search(card("c", "Cerulean Suites"), card("d", "Delta Court"));
const reply = (meta: LegacyReplyMeta | null, content = "Here you go.") => ({ id: "m1", content, meta });
const options = { lang: "en" as const, role: "USER" as const };

describe("legacy rules (as the dock showed them)", () => {
  test("old reply without usage or mentionedListings: first listing of the last search, every photo", () => {
    const { card: featured, photos } = legacyListingMedia([first, last], undefined, false);
    expect(featured?.slug).toBe("c");
    expect(photos.map((photo) => photo.alt)).toEqual(["Alpha Residence", "Beta Tower", "Cerulean Suites", "Delta Court"]);
  });

  test("newer reply: only the named listing gets the card and its photos; other pictures stay", () => {
    const { card: featured, photos } = legacyListingMedia([first, upload], ["b"], true);
    expect(featured?.slug).toBe("b");
    expect(photos.map((photo) => photo.alt)).toEqual(["Beta Tower", "Uploaded photo"]);
  });

  test("newer reply that names no listing (a count answer): no card, no listing photos", () => {
    const { card: featured, photos } = legacyListingMedia([first], [], true);
    expect(featured).toBeNull();
    expect(photos).toEqual([]);
    expect(legacyListingMedia([first], undefined, true).card).toBeNull();
  });
});

describe("legacyBlocks", () => {
  test("order photos → featured listing → tables, ≤ 3 photos, empty tables dropped, read-only ids", () => {
    const blocks = legacyBlocks(reply({ tools: [first, last, rates, emptyTable] }), options, specIndex([]));
    expect(blocks.map((block) => block.component)).toEqual([MEDIA_GALLERY_COMPONENT, LISTING_CARDS_COMPONENT, DATA_TABLE_COMPONENT]);
    expect(blocks.map((block) => block.seq)).toEqual([0, 1, 2]);
    expect(blocks.map((block) => block.alias)).toEqual(["b1", "b2", "b3"]);
    expect(blocks.map((block) => block.id)).toEqual(["blk_legacy_m1_0", "blk_legacy_m1_1", "blk_legacy_m1_2"]);
    expect(blocks.every((block) => block.legacy === true && block.status === "ready" && block.rev === 0)).toBe(true);
    expect((blocks[0].props as { images: unknown[] }).images).toHaveLength(3);
    expect(blocks[1].owner).toEqual({ kind: "turn", step: 1 });
    expect(blocks[2].owner).toEqual({ kind: "turn", step: 2 });
  });

  test("unregistered components keep the raw props and a readable fallback", () => {
    const blocks = legacyBlocks(reply({ tools: [last, rates] }), options, specIndex([]));
    expect(blocks[1].props).toEqual({ items: [card("c", "Cerulean Suites")] });
    expect(blocks[1].fallback).toBe("Cerulean Suites · RM 1,200,000 · Kuala Lumpur");
    expect(blocks[2].fallback).toBe("Bank | Rate\nHSBC | 3.70%\nMaybank | 3.85%");
    expect(blocks[0].fallback).toBe("Cerulean Suites, Delta Court");
  });

  test("the answer's own markdown table hides the step tables (N14)", () => {
    const content = "| Bank | Rate |\n|---|---|\n| HSBC | 3.70% |";
    expect(legacyBlocks(reply({ tools: [rates] }, content), options).map((block) => block.component)).toEqual([]);
  });

  test("replies with GenUI blocks or nothing to show give no legacy blocks", () => {
    expect(legacyBlocks(reply({ tools: [rates], ui: { v: 1, blocks: ["blk_x"] } }), options)).toEqual([]);
    expect(legacyBlocks(reply(null), options)).toEqual([]);
    expect(legacyBlocks(reply({ tools: [{ tool: "settings_read" }] }), options)).toEqual([]);
  });

  test("registered components present the old shapes (spec props, fallback and version)", () => {
    const tableProps = z.object({ columns: z.array(z.string()), rows: z.array(z.array(z.union([z.string(), z.number()]))) });
    const tableSpec = defineComponent<z.infer<typeof tableProps>>({
      id: DATA_TABLE_COMPONENT,
      version: 2,
      title: { en: "Table", zh: "表格", ms: "Jadual" },
      whenToUse: "Any result table.",
      props: tableProps,
      roles: ["ADMIN", "AGENT", "USER"],
      sources: [{ tool: "*", present: (input) => (input.result?.table ? { props: input.result.table } : null) }],
      actions: {},
      variants: { narrow: "scroll", regular: "table", wide: "table" },
      limits: { maxBytes: 8192 },
      fallback: (props, lang) => `${props.rows.length} rows (${lang})`,
      replay: () => "data-table",
    });
    const [block] = legacyBlocks(reply({ tools: [rates] }), { lang: "ms", role: "USER" }, specIndex([tableSpec]));
    expect(block).toMatchObject({ component: DATA_TABLE_COMPONENT, version: 2, fallback: "2 rows (ms)", props: rates.table });
  });
});
