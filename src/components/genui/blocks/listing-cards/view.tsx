"use client";

/**
 * listing-cards view: the site's PropertyCard (compact) for each listing of the block. Narrow
 * container: one row that scrolls sideways; regular: 2 columns (first 4); wide / Expand: 3 columns.
 * The agent variant adds the status badge, views and enquiries under each card. card-actions.tsx
 * adds sort / "Show more" / "Compare these" and the per-card actions. An old reply (legacy block)
 * keeps the "Featured listing" box it always had.
 */
import { useState } from "react";
import Link from "next/link";
import { PropertyCard, PropertyCardSkeleton, type PropertyCardData } from "@/components/property/property-card";
import { Badge } from "@/components/ui/badge";
import { CHAT_STRINGS, fillText } from "@/lib/chat/chat-i18n";
import { enumCodeLabel, labelize, STATUS_LABELS } from "@/lib/core/format";
import { AGENT_LISTING_STATUS_BADGE } from "@/lib/core/status-badges";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { CardActions, ListingToolbar } from "./card-actions";
import { LISTING_CARDS_TEXT, listingCountText, type ListingCardItem, type ListingCardsProps, type ListingCardsState } from "./spec";

/** Cards in the grid before "Show all" (regular / wide container). */
const GRID_FIRST = { regular: 4, wide: 6 } as const;

/** The site card's data from a block item; null for items without the raw fields (older data). */
function cardData(item: ListingCardItem): PropertyCardData | null {
  if (item.priceValue === undefined) return null;
  return {
    id: item.id ?? item.slug,
    slug: item.slug,
    title: item.title,
    price: item.priceValue,
    originalPrice: item.originalPrice ?? null,
    psf: item.psf ?? null,
    listingType: item.listingType ?? "SALE",
    propertyType: item.propertyTypeCode ?? item.propertyType,
    tenure: item.tenureCode ?? item.tenure ?? "",
    bedrooms: item.bedrooms,
    bathrooms: item.bathrooms,
    carParks: item.carParks ?? 0,
    builtUp: item.builtUp ?? 0,
    address: item.address ?? item.city,
    images: JSON.stringify(item.image ? [item.image] : []),
    featured: item.featured,
    verification: item.verification,
    status: item.status,
    areaName: item.areaName ?? null,
    projectName: item.projectName ?? null,
  };
}

/**
 * The box old replies showed for their featured listing (it was rendered through jsx-preview, whose
 * parser wraps the markup in `div.jsx-parser`): kept as it was so old conversations look the same.
 */
function FeaturedListingBox({ item, viewListing }: { item: ListingCardItem; viewListing: string }) {
  return (
    <div className="flex w-full flex-col gap-1">
      <div className="jsx-parser">
        <div className="rounded-xl border p-3 w-full">
          <p className="text-xs uppercase tracking-wide text-neutral-500">Featured listing</p>
          <h3 className="mt-1 text-base font-semibold">{item.title}</h3>
          <p className="mt-0.5 text-sm font-semibold text-[#8a6d3b]">{item.price}</p>
          <p className="mt-0.5 text-xs text-neutral-500">{item.city} · {item.bedrooms} bd · {item.bathrooms} ba · {enumCodeLabel(item.propertyType)}</p>
        </div>
      </div>
      <Link href={`/property/${item.slug}`} className="text-xs font-medium text-bronze-dark hover:underline">
        {viewListing}
      </Link>
    </div>
  );
}

function AgentFacts({ item, lang }: { item: ListingCardItem; lang: BlockViewProps["lang"] }) {
  const text = LISTING_CARDS_TEXT[lang];
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px] text-muted-foreground">
      {item.status && (
        <Badge variant="outline" className={cn("font-medium", AGENT_LISTING_STATUS_BADGE[item.status])}>
          {STATUS_LABELS[item.status] ?? labelize(item.status)}
        </Badge>
      )}
      {item.views !== undefined && <span>{fillText(text.views, { n: item.views })}</span>}
      {item.enquiries !== undefined && <span>{fillText(text.enquiries, { n: item.enquiries })}</span>}
      {item.viewings ? <span>{fillText(text.viewings, { n: item.viewings })}</span> : null}
    </div>
  );
}

/** Grid visibility of the n-th card while collapsed: every card scrolls in the narrow row; the grid shows the first 4 / 6. */
function collapsedClass(index: number): string {
  if (index >= GRID_FIRST.wide) return "@[420px]:hidden";
  if (index >= GRID_FIRST.regular) return "@[420px]:hidden @[600px]:flex";
  return "";
}

const ROW_CLASS = "flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 @[420px]:grid @[420px]:grid-cols-2 @[420px]:overflow-visible @[420px]:pb-0 @[600px]:grid-cols-3";
const CELL_CLASS = "flex w-[min(78%,260px)] shrink-0 snap-start flex-col gap-1 @[420px]:w-auto";

export function View({ block, props, state, lang, role, expanded, readOnly, onAction }: BlockViewProps<ListingCardsProps, ListingCardsState>) {
  const [showAll, setShowAll] = useState(false);
  const text = LISTING_CARDS_TEXT[lang];
  const viewListing = CHAT_STRINGS[lang].viewListing;
  if (block.legacy && props.items[0]) return <FeaturedListingBox item={props.items[0]} viewListing={viewListing} />;
  if (props.items.length === 0) return <p className="text-xs text-muted-foreground">{text.none}</p>;

  const highlighted = new Set(props.highlight ?? []);
  const collapsed = !expanded && !showAll;
  const hiddenInGrid = props.items.length - GRID_FIRST.regular;
  const agentFacts = props.variant === "agent" && role === "AGENT";

  return (
    <section aria-label={props.title ?? listingCountText(props, lang)} className="@container flex w-full min-w-0 flex-col gap-2">
      <p className="pr-9 text-xs text-muted-foreground max-sm:pr-12">
        {props.title ? `${props.title} · ` : ""}{listingCountText(props, lang)}
      </p>
      <ListingToolbar props={props} lang={lang} role={role} readOnly={readOnly} state={state} onAction={onAction} />
      <div className={cn(ROW_CLASS, expanded && "@[420px]:grid-cols-3")}>
        {props.items.map((item, index) => {
          const data = cardData(item);
          return (
            <div key={item.slug} className={cn(CELL_CLASS, collapsed && collapsedClass(index))}>
              {data ? (
                <PropertyCard
                  property={data}
                  compact
                  className={cn("h-full", highlighted.has(item.slug) && "ring-2 ring-bronze/60")}
                />
              ) : (
                <FeaturedListingBox item={item} viewListing={viewListing} />
              )}
              {highlighted.has(item.slug) && <span className="sr-only">{text.mentioned}</span>}
              {agentFacts && <AgentFacts item={item} lang={lang} />}
              <CardActions item={item} variant={props.variant} lang={lang} role={role} readOnly={readOnly} state={state} onAction={onAction} />
            </div>
          );
        })}
      </div>
      {!expanded && hiddenInGrid > 0 && (
        <button
          type="button"
          onClick={() => setShowAll((current) => !current)}
          className={cn(
            "hidden h-8 w-fit items-center rounded-md px-2 text-xs font-medium text-bronze-dark hover:bg-muted max-sm:h-11 @[420px]:inline-flex",
            props.items.length <= GRID_FIRST.wide && !showAll && "@[600px]:hidden",
          )}
        >
          {showAll ? text.showFewer : fillText(text.showAll, { n: props.items.length })}
        </button>
      )}
    </section>
  );
}

export function Skeleton({ props }: BlockSkeletonProps<ListingCardsProps>) {
  const count = Math.min(props.expected ?? 4, GRID_FIRST.regular);
  return (
    <div aria-busy className="@container flex w-full min-w-0 flex-col gap-2">
      <div className="h-3 w-24 animate-pulse rounded bg-muted" />
      <div className={ROW_CLASS}>
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className={CELL_CLASS}>
            <PropertyCardSkeleton />
          </div>
        ))}
      </div>
    </div>
  );
}
