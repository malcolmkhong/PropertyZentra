/**
 * listing-detail (GENUI-DESIGN.md §3.3): one listing property_get returned, as the site's listing
 * card (non-compact) with its photos and key facts. The default component of property_get; a compare
 * (`ids`) is declined here, so the pipeline shows it as listing-compare. Props come only from the
 * tool's `property_detail` data (src/lib/ai/tools/executors/property-reads.ts). Pure: zod only.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

const MAX_PHOTOS = 12;
const MAX_FACILITIES = 30;

/** Site paths ("/uploads/…") or https URLs only — never data:, javascript: or plain http. */
const imageUrl = z.string().max(500).refine((url) => /^\/(?!\/)/.test(url) || url.startsWith("https://"), "image url must be a site path or https");
const text = (max: number) => z.string().max(max);

const listingDetail = z.object({
  id: z.string(),
  slug: z.string().min(1),
  title: z.string().min(1),
  /** formatted by the tool ("RM 598,000") */
  price: z.string(),
  priceValue: z.number(),
  originalPrice: z.number().nullable().optional(),
  psf: z.number().nullable().optional(),
  listingType: z.string(),
  /** label ("Serviced Residence") and code */
  propertyType: z.string(),
  propertyTypeCode: z.string(),
  tenure: z.string(),
  tenureCode: z.string(),
  bedrooms: z.number(),
  bathrooms: z.number(),
  carParks: z.number(),
  builtUp: z.number().nullable(),
  landArea: z.number().nullable().optional(),
  floor: z.number().nullable().optional(),
  totalFloors: z.number().nullable().optional(),
  city: z.string(),
  address: z.string().optional(),
  areaName: z.string().nullable().optional(),
  areaSlug: z.string().nullable().optional(),
  projectName: z.string().nullable().optional(),
  projectSlug: z.string().nullable().optional(),
  images: z.array(imageUrl).max(MAX_PHOTOS),
  verification: z.string().optional(),
  featured: z.boolean().optional(),
  status: z.string().optional(),
  agent: text(120).nullable().optional(),
  furnish: z.string().nullable().optional(),
  condition: z.string().nullable().optional(),
  occupancy: z.string().nullable().optional(),
  maintenanceFee: z.number().nullable().optional(),
  facilities: z.array(text(80)).max(MAX_FACILITIES).optional(),
  /** posted, as the screens show it (Malaysia time) */
  posted: z.string().optional(),
});
export type ListingDetail = z.infer<typeof listingDetail>;

const listingDetailProps = z.object({
  item: listingDetail,
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** skeleton while the tool runs */
  expected: z.number().int().positive().max(1).optional(),
});
export type ListingDetailProps = z.infer<typeof listingDetailProps>;

const listingDetailOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type ListingDetailOptions = z.infer<typeof listingDetailOptions>;

const toolData = z.object({ kind: z.literal("property_detail"), item: z.record(z.string(), z.unknown()) });

/** The tool's item → props (photos that break the URL rule are left out; the built-up size is `builtUpSqft` in the data). */
function presentDetail(input: PresentInput, options: ListingDetailOptions): PresentResult<ListingDetailProps> {
  const data = toolData.safeParse(input.result?.data);
  if (!data.success) return null; // a compare (property_compare) or older data: another component / the table
  const raw = data.data.item;
  const images = (Array.isArray(raw.images) ? raw.images : []).filter((url) => imageUrl.safeParse(url).success).slice(0, MAX_PHOTOS);
  const facilities = Array.isArray(raw.facilities) ? raw.facilities.filter((name): name is string => typeof name === "string").map((name) => name.slice(0, 80)).slice(0, MAX_FACILITIES) : undefined;
  const parsed = listingDetail.safeParse({ ...raw, builtUp: raw.builtUp ?? raw.builtUpSqft ?? null, images, facilities });
  if (!parsed.success) return null;
  return { props: { item: parsed.data, ...(options.title ? { title: options.title } : {}) } };
}

/** Chrome text of the view, per reader language (tool-written labels and values stay as written). */
export const LISTING_DETAIL_TEXT: Record<ChatLanguage, {
  facts: string; psf: string; builtUp: string; landArea: string; floor: string; floorOf: string; tenure: string; furnishing: string; condition: string;
  occupancy: string; maintenance: string; perMonth: string; area: string; project: string; agent: string; status: string; posted: string;
  facilities: string; moreFacilities: string; photos: string; open: string; bookViewing: string; rooms: string;
}> = {
  en: { facts: "Key facts", psf: "Price psf", builtUp: "Built-up", landArea: "Land area", floor: "Floor", floorOf: "{floor} of {total}", tenure: "Tenure", furnishing: "Furnishing", condition: "Condition", occupancy: "Occupancy", maintenance: "Maintenance", perMonth: "{amount}/month", area: "Area", project: "Project", agent: "Agent", status: "Status", posted: "Posted", facilities: "Facilities", moreFacilities: "+{n} more", photos: "Photos of {title}", open: "Open listing", bookViewing: "Book a viewing…", rooms: "{bed} bed · {bath} bath · {car} car park" },
  zh: { facts: "主要信息", psf: "每平方英尺价格", builtUp: "建筑面积", landArea: "土地面积", floor: "楼层", floorOf: "{floor} / {total} 层", tenure: "产权", furnishing: "装修", condition: "房屋状况", occupancy: "入住情况", maintenance: "管理费", perMonth: "每月 {amount}", area: "地区", project: "项目", agent: "经纪人", status: "状态", posted: "发布时间", facilities: "设施", moreFacilities: "还有 {n} 项", photos: "{title} 的照片", open: "打开房源", bookViewing: "预约看房…", rooms: "{bed} 卧 · {bath} 卫 · {car} 车位" },
  ms: { facts: "Fakta utama", psf: "Harga sekaki persegi", builtUp: "Keluasan binaan", landArea: "Keluasan tanah", floor: "Tingkat", floorOf: "{floor} daripada {total}", tenure: "Pegangan", furnishing: "Perabot", condition: "Keadaan", occupancy: "Penghunian", maintenance: "Penyelenggaraan", perMonth: "{amount}/bulan", area: "Kawasan", project: "Projek", agent: "Ejen", status: "Status", posted: "Disiarkan", facilities: "Kemudahan", moreFacilities: "+{n} lagi", photos: "Foto {title}", open: "Buka hartanah", bookViewing: "Tempah tontonan…", rooms: "{bed} bilik · {bath} bilik air · {car} tempat letak kereta" },
};

const clip = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1)}…`);

export const listingDetailSpec = defineComponent<ListingDetailProps, ListingDetailOptions>({
  id: "listing-detail",
  version: 1,
  title: { en: "Listing", zh: "房源", ms: "Hartanah" },
  whenToUse: "One listing from property_get (slug or id) as the site's listing card with its photos and key facts.",
  props: listingDetailProps,
  options: listingDetailOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: "property_get", default: true, skeleton: () => ({ expected: 1 }), present: presentDetail }],
  actions: {
    open: { kind: "navigate" },
    save: { kind: "site", api: "/api/saved-properties" },
    bookViewing: {
      kind: "prompt",
      template: { en: "I'd like to book a viewing of \"{title}\".", zh: "我想预约看房：「{title}」。", ms: "Saya ingin menempah tontonan untuk \"{title}\"." },
    },
  },
  variants: {
    narrow: "the listing card, a sideways row of the other photos, key facts in two columns, facilities as chips",
    regular: "card on the left, key facts on the right; photos and facilities below",
    wide: "the same with larger photos and every facility (Expand dialog)",
  },
  limits: { maxItems: MAX_PHOTOS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const item = props.item;
    const text = LISTING_DETAIL_TEXT[lang];
    const facts = [
      item.listingType === "RENT" ? fillText(text.perMonth, { amount: item.price }) : item.price,
      item.propertyType,
      fillText(text.rooms, { bed: item.bedrooms, bath: item.bathrooms, car: item.carParks }),
      ...(item.builtUp ? [`${item.builtUp} sqft`] : []),
      item.tenure,
      item.areaName ?? item.city,
    ];
    return `${props.title ? `${props.title}: ` : ""}${item.title} — ${facts.join(" · ")} · /property/${item.slug}`;
  },
  replay(props) {
    return clip(`listing ${props.item.slug} (${props.item.price}, ${props.item.bedrooms} bd, ${props.item.areaName ?? props.item.city})`, GENUI_LIMITS.replayMaxChars);
  },
});
