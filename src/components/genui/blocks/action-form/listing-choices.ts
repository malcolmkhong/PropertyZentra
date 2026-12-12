/**
 * The listings a conversation has shown (for the action-form listing picker): the items of its
 * listing-cards and listing-compare blocks and the listing of listing-detail blocks, each once, in
 * the order the blocks were shown. Pure: reads the dock's block map, no React.
 */
import type { UiBlock } from "@/lib/genui/types";

export type ListingChoice = { slug: string; title: string };

/** Most listings the picker offers. */
const MAX_CHOICES = 30;

type Named = { slug?: unknown; title?: unknown };

function listingsOf(block: UiBlock): Named[] {
  if (block.status !== "ready" && block.status !== "done") return [];
  const props = (block.props ?? {}) as { items?: unknown; item?: unknown };
  if (block.component === "listing-cards" || block.component === "listing-compare") return Array.isArray(props.items) ? (props.items as Named[]) : [];
  if (block.component === "listing-detail") return props.item && typeof props.item === "object" ? [props.item as Named] : [];
  return [];
}

export function conversationListings(blocks: Readonly<Record<string, UiBlock>>): ListingChoice[] {
  const ordered = Object.values(blocks).sort((a, b) => (a.updatedAt ?? "").localeCompare(b.updatedAt ?? "") || a.seq - b.seq);
  const found = new Map<string, ListingChoice>();
  for (const block of ordered) {
    for (const item of listingsOf(block)) {
      if (typeof item.slug === "string" && typeof item.title === "string" && item.slug && !found.has(item.slug)) found.set(item.slug, { slug: item.slug, title: item.title });
    }
  }
  return [...found.values()].slice(0, MAX_CHOICES);
}
