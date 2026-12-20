"use client";

/**
 * listing-compare view: the /compare page's comparison table (CompareTable + buildCompareRows from
 * src/components/property/compare/) with narrow columns. Collapsed: the first rows and
 * "Show all rows"; Expand: every row. A link opens the same listings on the compare page.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { buildCompareRows } from "@/components/property/compare/compare-rows";
import { CompareTable } from "@/components/property/compare/compare-table";
import { MAX_COMPARE, sharedFacilities, type CompareItem } from "@/components/property/compare/compare-types";
import { fillText } from "@/lib/chat/chat-i18n";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { LISTING_COMPARE_TEXT, type CompareListing, type ListingCompareProps } from "./spec";

/** Rows before "Show all rows" (price, psf, built-up, bedrooms, bathrooms, car parks, tenure). */
const FIRST_ROWS = 7;

/** The compare page's listing shape from a block item. */
function compareItem(item: CompareListing): CompareItem {
  return {
    id: item.id,
    slug: item.slug,
    title: item.title,
    price: item.priceValue,
    psf: item.psf ?? null,
    listingType: item.listingType,
    address: item.address,
    builtUp: item.builtUp ?? 0,
    bedrooms: item.bedrooms,
    bathrooms: item.bathrooms,
    carParks: item.carParks,
    tenure: item.tenureCode,
    furnish: item.furnish ?? null,
    condition: item.condition ?? null,
    occupancy: item.occupancy ?? null,
    maintenanceFee: item.maintenanceFee ?? null,
    propertyType: item.propertyTypeCode,
    verification: item.verification ?? "UNVERIFIED",
    images: JSON.stringify(item.image ? [item.image] : []),
    facilities: JSON.stringify(item.facilities ?? []),
    area: item.areaName && item.areaSlug ? { name: item.areaName, slug: item.areaSlug, state: "" } : null,
    project: item.projectName && item.projectSlug ? { name: item.projectName, slug: item.projectSlug, floors: null } : null,
  };
}

export function View({ props, lang, expanded }: BlockViewProps<ListingCompareProps>) {
  const [facilitiesOpen, setFacilitiesOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const text = LISTING_COMPARE_TEXT[lang];
  const items = useMemo(() => props.items.map(compareItem), [props.items]);
  const allSale = items.every((item) => item.listingType === "SALE");
  const rows = useMemo(() => buildCompareRows(allSale), [allSale]);
  const shared = useMemo(() => sharedFacilities(items), [items]);
  const all = expanded || showAll;
  const comparePage = `/compare?ids=${encodeURIComponent(props.items.slice(0, MAX_COMPARE).map((item) => item.slug).join(","))}`;

  return (
    <section aria-label={props.title ?? fillText(text.comparing, { n: items.length })} className="flex w-full min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 pr-9 text-xs max-sm:pr-12">
        <p className="text-muted-foreground">
          {props.title ? `${props.title} · ` : ""}{fillText(text.comparing, { n: items.length })}
        </p>
        <Link href={comparePage} className="inline-flex h-8 items-center rounded-md px-2 font-medium text-bronze-dark hover:bg-muted max-sm:h-11">
          {text.openPage}
        </Link>
      </div>
      <CompareTable
        items={items}
        rows={all ? rows : rows.slice(0, FIRST_ROWS)}
        allSale={allSale}
        sharedFacilities={shared}
        facilitiesOpen={facilitiesOpen}
        onToggleFacilities={() => setFacilitiesOpen((open) => !open)}
        compact
      />
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        {!expanded && (
          <button type="button" onClick={() => setShowAll((current) => !current)} className="h-7 rounded-md px-1.5 font-medium text-bronze-dark hover:bg-muted max-sm:h-11">
            {showAll ? text.showFewer : fillText(text.showAll, { n: rows.length + 2 })}
          </button>
        )}
        {all && <span>{text.note}</span>}
      </div>
    </section>
  );
}

export function Skeleton({ props }: BlockSkeletonProps<ListingCompareProps>) {
  const columns = Math.min(props.expected ?? 2, 3);
  return (
    <div aria-busy className="w-full overflow-hidden rounded-lg border">
      {Array.from({ length: 6 }, (_, row) => (
        <div key={row} className="flex gap-3 border-b px-2.5 py-2 last:border-0">
          <div className="h-3 w-20 animate-pulse rounded bg-muted" />
          {Array.from({ length: columns }, (_, column) => (
            <div key={column} className="h-3 flex-1 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ))}
    </div>
  );
}
