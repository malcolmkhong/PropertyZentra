/**
 * Old replies as blocks (GENUI-DESIGN.md §5.4, owner decision 6) — pure and client-safe. A reply
 * stored before GenUI (no `meta.ui`) is shown through virtual, read-only blocks rebuilt from its
 * `meta.tools` with exactly the rules the dock used (src/components/chat/assistant-message.tsx):
 *
 * - photos (≤ 3): every tool image; for replies that name their listings (`mentionedListings`, or
 *   any reply with a usage line) photos of searched listings only for the named ones → media-gallery;
 * - the featured listing: the first named listing, or for older replies the first listing of the
 *   last search → listing-cards with that one listing;
 * - every non-empty step table, unless the answer has its own markdown table (N14) → data-table.
 *
 * Order (seq) = today's visual order: photos → featured listing → tables. Action cards, the old
 * "awaiting approval" notice and link chips are not blocks (the dock renders them from meta.tools).
 * When a component is not registered (or its presenter declines), the block keeps the raw legacy
 * props and a readable fallback, so the renderer's fallback path still shows the content.
 */
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ActorRole } from "@/lib/ai/assistants/types";
import { DATA_TABLE_COMPONENT, blockAlias, type ComponentId, type PresentInput, type UiBlock } from "@/lib/genui/types";
import { REGISTRY_SPECS, defaultOptions, sourceFor, type SpecIndex } from "@/lib/genui/present";

export const MEDIA_GALLERY_COMPONENT: ComponentId = "media-gallery";
export const LISTING_CARDS_COMPONENT: ComponentId = "listing-cards";

/** Photos shown per old reply. */
const LEGACY_MAX_PHOTOS = 3;
/** Rows of an old table in the fallback text (the old table showed 10). */
const LEGACY_TABLE_ROWS = 10;

type LegacyTable = { columns: string[]; rows: (string | number)[][] };
type LegacyPhoto = { url: string; alt: string };

/** The parts of a stored step record the adapter reads (ChatMessage meta.tools[]). */
export type LegacyToolRecord = { tool: string; output?: unknown; table?: LegacyTable; images?: LegacyPhoto[] };

/** The parts of a stored reply's meta the adapter reads. */
export type LegacyReplyMeta = { tools?: LegacyToolRecord[]; mentionedListings?: string[]; usage?: unknown; ui?: unknown };

/** An old `property_cards` item (formatted price). */
export type LegacyListingCard = { title: string; price: string; city: string; bedrooms: number; bathrooms: number; propertyType: string; slug: string };

/** A markdown table in the answer (header row, then a |---| row): the step's data table would repeat it (N14). */
const MARKDOWN_TABLE = /^\s*\|.*\|\s*$\r?\n^\s*\|?\s*:?-{3,}/m;

/** Listings the reply's searches returned, in step order (property_cards outputs). */
function searchedListings(tools: LegacyToolRecord[]): LegacyListingCard[][] {
  return tools.flatMap((toolCall) => {
    const output = toolCall.output as { kind?: string; items?: LegacyListingCard[] } | undefined;
    return output?.kind === "property_cards" && Array.isArray(output.items) && output.items.length > 0 ? [output.items] : [];
  });
}

/** The featured listing and the photos of an old reply — the dock's former `replyListingMedia` rules. */
export function legacyListingMedia(tools: LegacyToolRecord[], mentioned: string[] | undefined, isNewReply: boolean): { card: LegacyListingCard | null; photos: LegacyPhoto[] } {
  const photos = tools.flatMap((toolCall) => toolCall.images ?? []).filter((image) => !!image.url);
  const searches = searchedListings(tools);
  if (mentioned === undefined && !isNewReply) return { card: searches[searches.length - 1]?.[0] ?? null, photos };
  const bySlug = new Map(searches.flat().map((card) => [card.slug, card]));
  const named = (mentioned ?? []).map((slug) => bySlug.get(slug)).filter((card): card is LegacyListingCard => !!card);
  // photos of searched listings show only for the named ones; other pictures (uploads, one listing's detail) stay
  const searchedTitles = new Set([...bySlug.values()].map((card) => card.title));
  const namedTitles = new Set(named.map((card) => card.title));
  return { card: named[0] ?? null, photos: photos.filter((photo) => !searchedTitles.has(photo.alt) || namedTitles.has(photo.alt)) };
}

/** The tables of an old reply the dock showed: non-empty, and none when the answer has its own markdown table. */
export function legacyTables(tools: LegacyToolRecord[], content: string): { step: number; tool: string; table: LegacyTable }[] {
  if (MARKDOWN_TABLE.test(content)) return [];
  return tools.flatMap((toolCall, step) => (toolCall.table && toolCall.table.rows.length > 0 ? [{ step, tool: toolCall.tool, table: toolCall.table }] : []));
}

type LegacyPiece = { component: ComponentId; step: number; input: Omit<PresentInput, "role" | "language">; raw: unknown; text: string };

function tableText(table: LegacyTable): string {
  const lines = [table.columns.join(" | "), ...table.rows.slice(0, LEGACY_TABLE_ROWS).map((row) => row.map(String).join(" | "))];
  return lines.join("\n");
}

function legacyPieces(content: string, meta: LegacyReplyMeta): LegacyPiece[] {
  const tools = meta.tools ?? [];
  const { card, photos } = legacyListingMedia(tools, meta.mentionedListings, Boolean(meta.usage));
  const pieces: LegacyPiece[] = [];
  const shownPhotos = photos.slice(0, LEGACY_MAX_PHOTOS);
  if (shownPhotos.length > 0) {
    pieces.push({
      component: MEDIA_GALLERY_COMPONENT,
      step: Math.max(0, tools.findIndex((toolCall) => (toolCall.images ?? []).length > 0)),
      input: { tool: "property_get", args: {}, outcome: "EXECUTED", result: { summary: "", images: shownPhotos } },
      raw: { images: shownPhotos },
      text: shownPhotos.map((photo) => photo.alt).filter(Boolean).join(", "),
    });
  }
  if (card) {
    const items = [card];
    pieces.push({
      component: LISTING_CARDS_COMPONENT,
      step: Math.max(0, tools.findIndex((toolCall) => searchedListings([toolCall]).flat().some((item) => item.slug === card.slug))),
      input: { tool: "property_search", args: {}, outcome: "EXECUTED", result: { summary: "", data: { kind: "property_cards", items } } },
      raw: { items },
      text: [card.title, card.price, card.city].filter(Boolean).join(" · "),
    });
  }
  for (const { step, tool, table } of legacyTables(tools, content)) {
    pieces.push({ component: DATA_TABLE_COMPONENT, step, input: { tool, args: {}, outcome: "EXECUTED", result: { summary: "", table } }, raw: { table }, text: tableText(table) });
  }
  return pieces;
}

/** The registered component's props + fallback for a piece, or null to keep the raw legacy shape. */
function presented(piece: LegacyPiece, input: PresentInput, specs: SpecIndex): { props: unknown; fallback: string; version: number } | null {
  const spec = specs.byId(piece.component);
  const source = spec && sourceFor(spec, input.tool, input.role);
  if (!spec || !source) return null;
  try {
    const out = source.present(input, defaultOptions(spec));
    const parsed = out ? spec.props.safeParse(out.props) : null;
    if (!parsed?.success) return null;
    return { props: parsed.data, fallback: spec.fallback(parsed.data, input.language).trim() || piece.text, version: spec.version };
  } catch {
    return null;
  }
}

/**
 * Virtual read-only blocks of a reply stored before GenUI (no `meta.ui`); [] for a reply with
 * GenUI blocks or nothing to show. Ids are stable per message ("blk_legacy_<messageId>_<n>").
 */
export function legacyBlocks(
  message: { id: string; content: string; meta?: LegacyReplyMeta | null },
  options: { lang: ChatLanguage; role: ActorRole },
  specs: SpecIndex = REGISTRY_SPECS,
): UiBlock[] {
  const meta = message.meta;
  if (!meta || meta.ui) return [];
  return legacyPieces(message.content, meta).map((piece, seq) => {
    const input: PresentInput = { ...piece.input, role: options.role, language: options.lang };
    const shown = presented(piece, input, specs);
    return {
      id: `blk_legacy_${message.id}_${seq}`,
      alias: blockAlias(seq + 1),
      component: piece.component,
      version: shown?.version ?? 1,
      rev: 0,
      seq,
      status: "ready",
      owner: { kind: "turn", step: piece.step },
      props: shown?.props ?? piece.raw,
      fallback: shown?.fallback ?? piece.text,
      legacy: true,
    };
  });
}
