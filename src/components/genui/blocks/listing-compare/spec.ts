/**
 * listing-compare (GENUI-DESIGN.md §3.3): two to five listings property_get compared (`ids`), drawn as
 * the /compare page's table (src/components/property/compare/). Shown automatically when the
 * tool's default (listing-detail) declines a compare result. Props come only from the tool's
 * `property_compare` data (src/lib/ai/tools/executors/property-reads.ts). Pure: zod only.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

/** property_get compares at most 5 listings. */
const MAX_LISTINGS = 5;
const MAX_FACILITIES = 30;

const compareListing = z.object({
  id: z.string(),
  slug: z.string().min(1),
  title: z.string().min(1),
  /** formatted by the tool ("RM 598,000") */
  price: z.string(),
  priceValue: z.number(),
  psf: z.number().nullable().optional(),
  listingType: z.string(),
  propertyType: z.string(),
  propertyTypeCode: z.string(),
  tenure: z.string(),
  tenureCode: z.string(),
  bedrooms: z.number(),
  bathrooms: z.number(),
  carParks: z.number(),
  builtUp: z.number().nullable(),
  city: z.string(),
  address: z.string().optional(),
  areaName: z.string().nullable().optional(),
  areaSlug: z.string().nullable().optional(),
  projectName: z.string().nullable().optional(),
  projectSlug: z.string().nullable().optional(),
  image: z.string().max(500).refine((url) => /^\/(?!\/)/.test(url) || url.startsWith("https://")).optional(),
  verification: z.string().optional(),
  furnish: z.string().nullable().optional(),
  condition: z.string().nullable().optional(),
  occupancy: z.string().nullable().optional(),
  maintenanceFee: z.number().nullable().optional(),
  facilities: z.array(z.string().max(80)).max(MAX_FACILITIES).optional(),
});
export type CompareListing = z.infer<typeof compareListing>;

const listingCompareProps = z.object({
  items: z.array(compareListing).max(MAX_LISTINGS),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** skeleton while the tool runs: how many columns */
  expected: z.number().int().positive().max(MAX_LISTINGS).optional(),
});
export type ListingCompareProps = z.infer<typeof listingCompareProps>;

const listingCompareOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type ListingCompareOptions = z.infer<typeof listingCompareOptions>;

const toolData = z.object({ kind: z.literal("property_compare"), items: z.array(z.record(z.string(), z.unknown())) });

/** The tool's listings in its order (the built-up size is `builtUpSqft` in the data); unreadable ones are left out. */
function presentCompare(input: PresentInput, options: ListingCompareOptions): PresentResult<ListingCompareProps> {
  const data = toolData.safeParse(input.result?.data);
  if (!data.success) return null;
  const items = data.data.items.flatMap((raw) => {
    const facilities = Array.isArray(raw.facilities) ? raw.facilities.filter((name): name is string => typeof name === "string").map((name) => name.slice(0, 80)).slice(0, MAX_FACILITIES) : undefined;
    const parsed = compareListing.safeParse({ ...raw, builtUp: raw.builtUp ?? raw.builtUpSqft ?? null, facilities, image: raw.image ?? undefined });
    return parsed.success ? [parsed.data] : [];
  }).slice(0, MAX_LISTINGS);
  if (items.length < 2) return null; // nothing to compare: the table (or no block)
  return { props: { items, ...(options.title ? { title: options.title } : {}) } };
}

const expectedColumns = (args: Record<string, unknown>) => {
  const refs = [...(Array.isArray(args.ids) ? args.ids : []), ...(Array.isArray(args.slugs) ? args.slugs : [])];
  return { expected: Math.min(MAX_LISTINGS, Math.max(2, refs.length)) };
};

/** Chrome text of the view, per reader language (the site's comparison table itself is English, as on /compare). */
export const LISTING_COMPARE_TEXT: Record<ChatLanguage, { comparing: string; openPage: string; showAll: string; showFewer: string; note: string }> = {
  en: { comparing: "Comparing {n} listings", openPage: "Open on the compare page", showAll: "Show all {n} rows", showFewer: "Show fewer", note: "Estimated repayment: 90% financing, 4.0% p.a., 35 years (indicative)." },
  zh: { comparing: "对比 {n} 个房源", openPage: "在对比页面打开", showAll: "显示全部 {n} 行", showFewer: "收起", note: "月供估算：贷款 90%，年利率 4.0%，35 年（仅供参考）。" },
  ms: { comparing: "Membandingkan {n} hartanah", openPage: "Buka di halaman perbandingan", showAll: "Tunjuk semua {n} baris", showFewer: "Tunjuk kurang", note: "Anggaran bayaran balik: pembiayaan 90%, 4.0% setahun, 35 tahun (anggaran)." },
};

function listingLine(item: CompareListing, index: number): string {
  const facts = [item.price + (item.listingType === "RENT" ? " /mo" : ""), item.propertyType, `${item.bedrooms} bd / ${item.bathrooms} ba`, ...(item.builtUp ? [`${item.builtUp} sqft`] : []), item.tenure, item.areaName ?? item.city];
  return `${index + 1}. ${item.title} — ${facts.join(" · ")} · /property/${item.slug}`;
}

const clip = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1)}…`);

export const listingCompareSpec = defineComponent<ListingCompareProps, ListingCompareOptions>({
  id: "listing-compare",
  version: 1,
  title: { en: "Comparison", zh: "房源对比", ms: "Perbandingan" },
  whenToUse: "2–5 listings from property_get with ids, side by side as the site's comparison table (best value per row highlighted).",
  props: listingCompareProps,
  options: listingCompareOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: "property_get", skeleton: expectedColumns, present: presentCompare }],
  actions: { open: { kind: "navigate" } },
  variants: {
    narrow: "the comparison table scrolls sideways (narrow columns), first 7 rows + \"Show all rows\"",
    regular: "the same table, two listings fit without scrolling",
    wide: "every row (Expand dialog)",
  },
  limits: { maxItems: MAX_LISTINGS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    return [`${props.title ? `${props.title} — ` : ""}${fillText(LISTING_COMPARE_TEXT[lang].comparing, { n: props.items.length })}:`, ...props.items.map(listingLine)].join("\n");
  },
  replay(props) {
    return clip(`compare ${props.items.length} listings: ${props.items.map((item) => item.slug).join(", ")}`, GENUI_LIMITS.replayMaxChars);
  },
  merge(current, incoming) {
    const seen = new Set(current.items.map((item) => item.slug));
    return { ...current, items: [...current.items, ...incoming.items.filter((item) => !seen.has(item.slug))].slice(0, MAX_LISTINGS) };
  },
});
