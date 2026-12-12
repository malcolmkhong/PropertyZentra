/**
 * map-markers (GENUI-DESIGN.md §3.3, phase 3): the found listings (property_search) or coverage
 * areas (areas_list) as pins on the site's map. Model-selected only (`view`), shown only when at
 * least one result has a location. Coordinates, titles and prices come from the tool's raw `data`;
 * the map's centre and zoom are worked out by the view from the pins. Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

const MAX_MARKERS = 40;

/** Links stay on this site ("/property/…", "/areas/…"). */
const sitePath = z.string().max(300).regex(/^\/(?!\/)[^\s"'<>]*$/, "site path only");

const marker = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  label: z.string().min(1).max(160),
  /** formatted price (listing) or a short fact ("5 active listings") */
  detail: z.string().max(60).optional(),
  href: sitePath.optional(),
  kind: z.enum(["property", "area"]),
});
export type MapMarkerItem = z.infer<typeof marker>;

const mapMarkersProps = z.object({
  markers: z.array(marker).max(MAX_MARKERS),
  /** results without a location (left off the map, named in the list) */
  unplaced: z.number().int().min(0).optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
  /** skeleton while the tool runs */
  expected: z.number().int().positive().max(MAX_MARKERS).optional(),
});
export type MapMarkersProps = z.infer<typeof mapMarkersProps>;

const mapMarkersOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type MapMarkersOptions = z.infer<typeof mapMarkersOptions>;

type Located = { latitude?: unknown; longitude?: unknown };
const coordinates = (row: Located) =>
  typeof row.latitude === "number" && typeof row.longitude === "number" && Number.isFinite(row.latitude) && Number.isFinite(row.longitude) && !(row.latitude === 0 && row.longitude === 0)
    ? { lat: row.latitude, lng: row.longitude }
    : null;

type ListingRow = Located & { slug?: string; title?: string; price?: string };
type AreaRow = Located & { slug?: string; name?: string; activeListings?: number };

/** Pins from rows with a location; the rest are counted as unplaced. Null when nothing can be placed. */
function pins<R extends Located>(rows: R[], toMarker: (row: R, at: { lat: number; lng: number }) => unknown, options: MapMarkersOptions): PresentResult<MapMarkersProps> {
  const markers: MapMarkerItem[] = [];
  for (const row of rows) {
    const at = coordinates(row);
    const parsed = at ? marker.safeParse(toMarker(row, at)) : null;
    if (parsed?.success && markers.length < MAX_MARKERS) markers.push(parsed.data);
  }
  if (markers.length === 0) return null; // no location in the result: no map
  const unplaced = rows.length - markers.length;
  return { props: { markers, ...(unplaced > 0 ? { unplaced } : {}), ...(options.title ? { title: options.title } : {}) } };
}

function presentListings(input: PresentInput, options: MapMarkersOptions): PresentResult<MapMarkersProps> {
  const data = input.result?.data as { kind?: string; items?: ListingRow[] } | undefined;
  if (data?.kind !== "property_cards" || !Array.isArray(data.items)) return null;
  return pins(data.items, (item, at) => ({
    ...at,
    label: item.title,
    ...(item.price ? { detail: item.price } : {}),
    ...(item.slug ? { href: `/property/${item.slug}` } : {}),
    kind: "property",
  }), options);
}

function presentAreas(input: PresentInput, options: MapMarkersOptions): PresentResult<MapMarkersProps> {
  const data = input.result?.data as { kind?: string; rows?: AreaRow[] } | undefined;
  if (data?.kind !== "areas" || !Array.isArray(data.rows)) return null;
  const text = MAP_MARKERS_TEXT[input.language];
  return pins(data.rows, (row, at) => ({
    ...at,
    label: row.name,
    ...(typeof row.activeListings === "number" ? { detail: fillText(text.listings, { n: row.activeListings }) } : {}),
    ...(row.slug ? { href: `/areas/${row.slug}` } : {}),
    kind: "area",
  }), options);
}

export const MAP_MARKERS_TEXT: Record<ChatLanguage, { places: string; listings: string; unplaced: string; open: string }> = {
  en: { places: "{n} place(s) on the map", listings: "{n} active listings", unplaced: "{n} without a location", open: "Open" },
  zh: { places: "地图上的 {n} 个位置", listings: "{n} 个在售房源", unplaced: "{n} 个没有位置", open: "打开" },
  ms: { places: "{n} lokasi pada peta", listings: "{n} hartanah aktif", unplaced: "{n} tanpa lokasi", open: "Buka" },
};

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const mapMarkersSpec = defineComponent<MapMarkersProps, MapMarkersOptions>({
  id: "map-markers",
  version: 1,
  title: { en: "Map", zh: "地图", ms: "Peta" },
  whenToUse: "Pins on a map for found listings (property_search) or areas (areas_list) when the user asks where they are or wants to see them on a map.",
  props: mapMarkersProps,
  options: mapMarkersOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    { tool: "property_search", skeleton: () => ({ expected: 8 }), present: presentListings },
    { tool: "areas_list", skeleton: () => ({ expected: 12 }), present: presentAreas },
  ],
  actions: { open: { kind: "navigate" } },
  variants: {
    narrow: "180 px map (mounted when scrolled into view) with the places listed below it",
    regular: "240 px map, pins with price / name, tap a pin for its page",
    wide: "300 px map (Expand: 420 px) with the list of places beside it",
  },
  limits: { maxItems: MAX_MARKERS, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const text = MAP_MARKERS_TEXT[lang];
    const head = `${props.title ? `${props.title}: ` : ""}${fillText(text.places, { n: props.markers.length })}`;
    const lines = props.markers.map((item) => `- ${item.label}${item.detail ? ` — ${item.detail}` : ""}${item.href ? ` (${item.href})` : ""}`);
    return [head, ...lines, ...(props.unplaced ? [fillText(text.unplaced, { n: props.unplaced })] : [])].join("\n");
  },
  replay(props) {
    const kind = props.markers[0]?.kind === "area" ? "area(s)" : "listing(s)";
    return clip(`map of ${props.markers.length} ${kind}: ${props.markers.map((item) => item.label).join(", ")}`, GENUI_LIMITS.replayMaxChars);
  },
  merge(current, incoming) {
    const seen = new Set(current.markers.map((item) => item.href ?? `${item.lat},${item.lng}`));
    const added = incoming.markers.filter((item) => !seen.has(item.href ?? `${item.lat},${item.lng}`));
    return { ...current, markers: [...current.markers, ...added].slice(0, MAX_MARKERS), unplaced: (current.unplaced ?? 0) + (incoming.unplaced ?? 0) || undefined };
  },
});
