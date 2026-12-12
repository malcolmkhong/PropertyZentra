/** Map marker kinds and their colours / glyphs — shared by MapView pins and the page legends (server-safe). */
import type { MapMarker } from "./map-view";

export type MarkerKind = NonNullable<MapMarker["kind"]>;

export const MARKER_KIND_STYLE: Record<MarkerKind, { color: string; glyph: string }> = {
  property: { color: "#A88B63", glyph: "" },
  area: { color: "#252B30", glyph: "" },
  transit: { color: "#3C454D", glyph: "T" },
  education: { color: "#6D747B", glyph: "E" },
  shopping: { color: "#6D747B", glyph: "S" },
  healthcare: { color: "#B42318", glyph: "H" },
  groceries: { color: "#6D747B", glyph: "G" },
  parks: { color: "#5D7B5A", glyph: "P" },
  fnb: { color: "#A4562F", glyph: "F" },
  bank: { color: "#3C5A78", glyph: "B" },
  gas: { color: "#8A5A1B", glyph: "⛽" },
};
