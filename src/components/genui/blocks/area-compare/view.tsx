"use client";

/**
 * area-compare view: the site's sortable AreaTable (the /market-intelligence area analytics table)
 * with the block's columns and labels in the reader's language, area names linking to the area
 * pages, and "Listings in …" chips (a normal chat message) for the first areas. Expand shows the
 * whole table without its height cap.
 */
import Link from "next/link";
import AreaTable, { type AreaRow } from "@/components/public/area-table";
import { fillText } from "@/lib/chat/chat-i18n";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { AREA_COMPARE_TEXT, areaCountText, type AreaCompareProps } from "./spec";

/** Areas with a "Listings in …" chip (in the tool's order). */
const PROMPT_AREAS = 3;

export function View({ props, lang, expanded, readOnly, onAction }: BlockViewProps<AreaCompareProps>) {
  const text = AREA_COMPARE_TEXT[lang];
  if (props.rows.length === 0) return <p className="text-xs text-muted-foreground">{text.none}</p>;
  const rows: AreaRow[] = props.rows;

  return (
    <section aria-label={props.title ?? areaCountText(props, lang)} className="@container flex w-full min-w-0 flex-col gap-2">
      <p className="pr-9 text-xs text-muted-foreground max-sm:pr-12">
        {props.title ? <span className="font-medium text-foreground">{props.title} · </span> : null}
        {areaCountText(props, lang)}
      </p>
      <AreaTable
        rows={rows}
        columns={props.columns}
        labels={text.columns}
        initialSort={props.sort ?? null}
        sortLabel={(column) => fillText(text.sortBy, { column })}
        areaHref={(row) => `/areas/${row.slug}`}
        note={null}
        scrollClassName={expanded ? "max-h-none" : undefined}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        {!readOnly &&
          props.rows.slice(0, PROMPT_AREAS).map((row) => (
            <button
              key={row.slug}
              type="button"
              onClick={() => void onAction("listings", { area: row.name })}
              className="inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-bronze hover:text-bronze-dark max-sm:h-11 max-sm:px-3"
            >
              {fillText(text.listingsIn, { area: row.name })}
            </button>
          ))}
        {props.link && (
          <Link href={props.link} className="ml-auto inline-flex h-7 items-center text-[11px] font-medium text-bronze-dark hover:underline max-sm:h-11">
            {text.open} →
          </Link>
        )}
      </div>
    </section>
  );
}

export function Skeleton({ props }: BlockSkeletonProps<AreaCompareProps>) {
  const rows = Math.min(props.expected ?? 5, 8);
  return (
    <div aria-busy className="w-full overflow-hidden rounded-lg border">
      <div className="h-9 animate-pulse bg-muted/60" />
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex gap-3 border-t px-3 py-2.5">
          <div className="h-3 w-1/4 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/6 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/6 animate-pulse rounded bg-muted" />
          <div className="h-3 w-1/6 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
