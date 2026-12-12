/**
 * listing-cards (GENUI-DESIGN.md §3.3): the listings a search, the saved list or an agent's own
 * listings returned, drawn as the site's PropertyCard. Props come only from the tool's
 * `property_cards` data (src/lib/ai/tools/executors/property-reads.ts); the legacy adapter feeds old
 * replies through the same presenter with the older item shape (formatted price, no raw fields).
 * Block actions: more cards and another sort re-run the read tool (free, no AI); "Compare these"
 * asks the assistant; an agent's "Edit price" prepares property_update, a member's "Book a viewing" /
 * "Enquire" prepare viewing_request_create / enquiry_create (confirmation card).
 * Pure: zod only, no React, no DB (the engine and the dock both import it).
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

export const MAX_ITEMS = 20;
/** Cards a "Show more" asks for at once. */
export const MORE_STEP = 8;

/** Sorts the cards offer (property_search; my_listings adds views / enquiries). */
export const SEARCH_SORTS = ["NEWEST", "PRICE_ASC", "PRICE_DESC", "SIZE_DESC"] as const;
export const AGENT_SORTS = [...SEARCH_SORTS, "VIEWS", "ENQUIRIES"] as const;
export type ListingSort = (typeof AGENT_SORTS)[number];

const listingItem = z.object({
  /** absent on replies stored before ids were in the data */
  id: z.string().optional(),
  slug: z.string().min(1),
  title: z.string().min(1),
  /** formatted by the tool ("RM 760,000"): the text every reader sees */
  price: z.string(),
  priceValue: z.number().optional(),
  originalPrice: z.number().nullable().optional(),
  psf: z.number().nullable().optional(),
  listingType: z.string().optional(),
  /** label ("Serviced Residence"); the code is `propertyTypeCode` on newer data */
  propertyType: z.string(),
  propertyTypeCode: z.string().optional(),
  tenure: z.string().optional(),
  tenureCode: z.string().optional(),
  bedrooms: z.number(),
  bathrooms: z.number(),
  carParks: z.number().optional(),
  builtUp: z.number().nullable().optional(),
  /** area or city name */
  city: z.string(),
  address: z.string().optional(),
  areaName: z.string().nullable().optional(),
  projectName: z.string().nullable().optional(),
  image: z.string().optional(),
  verification: z.string().optional(),
  featured: z.boolean().optional(),
  status: z.string().optional(),
  /** agent variant (my_listings) */
  views: z.number().optional(),
  enquiries: z.number().optional(),
  viewings: z.number().optional(),
});
export type ListingCardItem = z.infer<typeof listingItem>;

const listingCardsProps = z.object({
  items: z.array(listingItem).max(MAX_ITEMS),
  /** search (public cards), saved (the user's watchlist), agent (my_listings: status, views, enquiries) */
  variant: z.enum(["search", "saved", "agent"]),
  /** all matches of the query (the cards may be the first page) */
  total: z.number().int().nonnegative().optional(),
  offset: z.number().int().nonnegative().optional(),
  /** the sort the tool was called with (a code of AGENT_SORTS) */
  sort: z.enum(AGENT_SORTS).optional(),
  /** slugs the answer names or the model highlighted: marked, and shown first unless the tool was asked for a sort */
  highlight: z.array(z.string()).optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** the site page with every result ("/properties") */
  link: z.string().optional(),
  /** skeleton while the tool runs: how many cards to reserve */
  expected: z.number().int().positive().max(MAX_ITEMS).optional(),
});
export type ListingCardsProps = z.infer<typeof listingCardsProps>;

const listingCardsOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** slugs from this step's result to show first and mark */
  highlight: z.array(z.string()).max(8).optional(),
});
export type ListingCardsOptions = z.infer<typeof listingCardsOptions>;

/** Cards whose change (new price, viewing request, enquiry) was prepared: slug → approval id (the card then says "sent for review"); `submitted` = the last one (set by the server). */
const listingCardsState = z.object({ proposed: z.record(z.string().max(200), z.string().max(64)).optional(), submitted: z.string().max(64).optional() });
export type ListingCardsState = z.infer<typeof listingCardsState>;

const toolData = z.object({ kind: z.literal("property_cards"), items: z.array(z.unknown()), total: z.number().optional(), offset: z.number().optional() });

/** The tool's card items; older data names the built-up size `builtUpSqft`. Unreadable items are skipped. */
function cardItems(raw: unknown[]): ListingCardItem[] {
  return raw.flatMap((entry) => {
    const record = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    const parsed = listingItem.safeParse({ ...record, builtUp: record.builtUp ?? record.builtUpSqft });
    return parsed.success ? [parsed.data] : [];
  });
}

/** Highlighted listings first (in highlight order), the rest in result order. */
function orderByHighlight(items: ListingCardItem[], highlight: string[]): ListingCardItem[] {
  const rank = (item: ListingCardItem) => { const index = highlight.indexOf(item.slug); return index < 0 ? highlight.length : index; };
  return items.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map(({ item }) => item);
}

function presentCards(variant: ListingCardsProps["variant"]) {
  return (input: PresentInput, options: ListingCardsOptions): PresentResult<ListingCardsProps> => {
    const data = toolData.safeParse(input.result?.data);
    if (!data.success) return null;
    const items = cardItems(data.data.items).slice(0, MAX_ITEMS);
    const found = new Set(items.map((item) => item.slug));
    const highlight = [...new Set([...(options.highlight ?? []), ...(input.mentionedListings ?? [])])].filter((slug) => found.has(slug));
    const sort = typeof input.args.sort === "string" ? input.args.sort.trim().toUpperCase() : "";
    const props: ListingCardsProps = {
      // an asked sort ("cheapest first") keeps the tool's order; the named listings are then only marked
      items: sort ? items : orderByHighlight(items, highlight),
      variant,
      ...(data.data.total !== undefined ? { total: data.data.total } : {}),
      ...(data.data.offset !== undefined ? { offset: data.data.offset } : {}),
      ...((AGENT_SORTS as readonly string[]).includes(sort) ? { sort: sort as ListingSort } : {}),
      ...(highlight.length ? { highlight } : {}),
      ...(options.title ? { title: options.title } : {}),
      ...(input.result?.link ? { link: input.result.link } : {}),
    };
    return { props, empty: items.length === 0 };
  };
}

/** Highlight slugs must be listings of this result (the model may not point at anything else). */
function highlightInResult(input: PresentInput, options: ListingCardsOptions): boolean {
  if (!options.highlight?.length) return true;
  const data = toolData.safeParse(input.result?.data);
  const slugs = new Set(data.success ? cardItems(data.data.items).map((item) => item.slug) : []);
  return options.highlight.every((slug) => slugs.has(slug));
}

const expectedCards = (fallbackCount: number) => (args: Record<string, unknown>) => {
  const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? Math.round(args.limit) : fallbackCount;
  return { expected: Math.min(MAX_ITEMS, Math.max(1, limit)) };
};

type ListingCardsText = {
  count: string; countOfTotal: string; none: string; showAll: string; showFewer: string; mentioned: string; views: string; enquiries: string; viewings: string; featured: string;
  more: string; sortBy: string; sorts: Record<ListingSort, string>; compare: string; book: string; enquire: string; editPrice: string; newPrice: string; openListing: string; cancel: string;
};

/** Chrome text of the view, per reader language (tool-written labels stay as the tool wrote them). */
export const LISTING_CARDS_TEXT: Record<ChatLanguage, ListingCardsText> = {
  en: {
    count: "{n} listing(s)", countOfTotal: "{n} of {total} listings", none: "No listings found.", showAll: "Show all {n}", showFewer: "Show fewer", mentioned: "In the answer", views: "{n} views", enquiries: "{n} enquiries", viewings: "{n} viewing requests", featured: "Featured listing",
    more: "Show {n} more", sortBy: "Sort", sorts: { NEWEST: "Newest", PRICE_ASC: "Price: low to high", PRICE_DESC: "Price: high to low", SIZE_DESC: "Largest", VIEWS: "Most viewed", ENQUIRIES: "Most enquiries" },
    compare: "Compare these", book: "Book a viewing", enquire: "Enquire", editPrice: "Edit price…", newPrice: "New asking price (RM)", openListing: "Open listing", cancel: "Cancel",
  },
  zh: {
    count: "{n} 个房源", countOfTotal: "共 {total} 个房源，显示 {n} 个", none: "没有找到房源。", showAll: "显示全部 {n} 个", showFewer: "收起", mentioned: "回答中提到", views: "{n} 次浏览", enquiries: "{n} 条咨询", viewings: "{n} 个看房请求", featured: "推荐房源",
    more: "再显示 {n} 个", sortBy: "排序", sorts: { NEWEST: "最新", PRICE_ASC: "价格从低到高", PRICE_DESC: "价格从高到低", SIZE_DESC: "面积最大", VIEWS: "浏览最多", ENQUIRIES: "咨询最多" },
    compare: "比较这些房源", book: "预约看房", enquire: "咨询", editPrice: "修改价格…", newPrice: "新要价（RM）", openListing: "打开房源页面", cancel: "取消",
  },
  ms: {
    count: "{n} hartanah", countOfTotal: "{n} daripada {total} hartanah", none: "Tiada hartanah ditemui.", showAll: "Tunjuk semua {n}", showFewer: "Tunjuk kurang", mentioned: "Dalam jawapan", views: "{n} tontonan", enquiries: "{n} pertanyaan", viewings: "{n} permintaan tontonan", featured: "Hartanah pilihan",
    more: "Tunjuk {n} lagi", sortBy: "Isih", sorts: { NEWEST: "Terbaru", PRICE_ASC: "Harga: rendah ke tinggi", PRICE_DESC: "Harga: tinggi ke rendah", SIZE_DESC: "Terbesar", VIEWS: "Paling dilihat", ENQUIRIES: "Paling banyak pertanyaan" },
    compare: "Bandingkan", book: "Tempah tontonan", enquire: "Tanya", editPrice: "Ubah harga…", newPrice: "Harga diminta baharu (RM)", openListing: "Buka hartanah", cancel: "Batal",
  },
};

/** "4 of 12 listings" / "4 listing(s)" in the reader's language. */
export function listingCountText(props: Pick<ListingCardsProps, "items" | "total">, lang: ChatLanguage): string {
  const text = LISTING_CARDS_TEXT[lang];
  const n = props.items.length;
  return props.total !== undefined && props.total > n ? fillText(text.countOfTotal, { n, total: props.total }) : fillText(text.count, { n });
}

function itemLine(item: ListingCardItem, index: number): string {
  const facts = [item.price, item.propertyType, `${item.bedrooms} bd / ${item.bathrooms} ba`, item.city, ...(item.status && item.status !== "ACTIVE" ? [item.status] : [])].filter(Boolean);
  return `${index + 1}. ${item.title} — ${facts.join(" · ")} · /property/${item.slug}`;
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

/** Longest listing name in a chat message ("Compare these listings: …"). */
const SHORT_TITLE_MAX = 40;

/** A listing's name for a message: its title up to the first " — " / " | " ("Sunway Velocity Two"), at most 40 characters. */
export function shortListingTitle(title: string): string {
  const head = title.split(/\s+[—–|]\s+|\s+-\s+/)[0].trim() || title.trim();
  return clip(head, SHORT_TITLE_MAX);
}

export const listingCardsSpec = defineComponent<ListingCardsProps, ListingCardsOptions, ListingCardsState>({
  id: "listing-cards",
  version: 1,
  title: { en: "Listings", zh: "房源", ms: "Hartanah" },
  whenToUse: "Listings from property_search, saved_properties_list or my_listings as the site's listing cards (photo, price, save, compare).",
  props: listingCardsProps,
  options: listingCardsOptions,
  state: listingCardsState,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    { tool: "property_search", default: true, skeleton: expectedCards(8), checkOptions: highlightInResult, present: presentCards("search") },
    { tool: "saved_properties_list", default: true, skeleton: expectedCards(10), checkOptions: highlightInResult, present: presentCards("saved") },
    { tool: "my_listings", default: true, roles: ["AGENT"], skeleton: expectedCards(10), checkOptions: highlightInResult, present: presentCards("agent") },
  ],
  actions: {
    open: { kind: "navigate" },
    save: { kind: "site", api: "/api/saved-properties" },
    addToCompare: { kind: "site", api: "/compare" },
    // re-reads without the AI (free, rate-limited): payload = only these args, the block is replaced
    more: { kind: "rerun", tool: "property_search", allowArgs: ["limit"] },
    sort: { kind: "rerun", tool: "property_search", allowArgs: ["sort"] },
    moreSaved: { kind: "rerun", tool: "saved_properties_list", allowArgs: ["limit"] },
    moreMine: { kind: "rerun", tool: "my_listings", allowArgs: ["limit"] },
    sortMine: { kind: "rerun", tool: "my_listings", allowArgs: ["sort"] },
    // payload { slugs, names }: the message names the listings (short titles); the platform note keeps the slugs
    compare: {
      kind: "prompt",
      template: { en: "Compare these listings: {names}", zh: "比较这些房源：{names}", ms: "Bandingkan hartanah ini: {names}" },
    },
    // a member's "Book a viewing" / "Enquire": the action-form fields inline on the card → confirmation card
    // (agents and admins open the listing page instead: `open`)
    bookViewing: { kind: "propose", tool: "viewing_request_create" },
    enquire: { kind: "propose", tool: "enquiry_create" },
    editPrice: { kind: "propose", tool: "property_update" },
    proposed: { kind: "state", persist: true },
  },
  variants: {
    narrow: "one row of compact cards that scrolls sideways (snap), \"Show all n\" stacks them",
    regular: "2-column grid of compact cards, first 4, \"Show all n\"",
    wide: "3-column grid, every card (Expand dialog)",
  },
  limits: { maxItems: MAX_ITEMS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    if (props.items.length === 0) return LISTING_CARDS_TEXT[lang].none;
    return [`${listingCountText(props, lang)}:`, ...props.items.map(itemLine)].join("\n");
  },
  replay(props) {
    const head = `${props.items.length}${props.total !== undefined && props.total > props.items.length ? ` of ${props.total}` : ""} listings${props.variant === "agent" ? " (agent's own)" : props.variant === "saved" ? " (saved)" : ""}`;
    return clip(props.items.length ? `${head}: ${props.items.map((item) => item.slug).join(", ")}` : `${head}: none`, GENUI_LIMITS.replayMaxChars);
  },
  merge(current, incoming) {
    const seen = new Set(current.items.map((item) => item.slug));
    const items = [...current.items, ...incoming.items.filter((item) => !seen.has(item.slug))].slice(0, MAX_ITEMS);
    const highlight = [...new Set([...(current.highlight ?? []), ...(incoming.highlight ?? [])])];
    // two result sets: their totals no longer describe one query, so the merged block counts its cards
    return { items, variant: current.variant, ...(highlight.length ? { highlight } : {}), ...(current.title ? { title: current.title } : {}), ...(current.link ? { link: current.link } : {}) };
  },
});
