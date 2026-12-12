"use client";

/**
 * market-kpis view: the site's StatCard tiles per group (a market series or the transaction
 * records), 2 per row in the dock and 4 per row when wide, the by-property-type list for
 * transactions and a link to the market intelligence page. Figures are written as the site
 * writes them; the tile figure is a step smaller on a narrow dock so "RM 1,250,000" fits.
 */
import Link from "next/link";
import { StatCard, StatCardSkeleton } from "@/components/shared/stat-card";
import { fillText } from "@/lib/chat/chat-i18n";
import { formatDate, formatRM } from "@/lib/core/format";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { groupHeading, kpiValueText, MARKET_KPIS_TEXT, type Kpi, type KpiGroup, type MarketKpisProps } from "./spec";

const GRID = "grid grid-cols-2 gap-2 @[600px]:grid-cols-4";
/** StatCard's figure (font-serif): smaller on a narrow dock and in the 4-column row. */
const TILE = "p-3 [&_.font-serif]:text-lg @[420px]:[&_.font-serif]:text-xl @[600px]:[&_.font-serif]:text-lg @[800px]:[&_.font-serif]:text-xl";

/** The tiles of a group: the average psf goes under the average price, so count + average + range fill whole rows. */
function tiles(group: KpiGroup): { item: Kpi; sub?: Kpi }[] {
  const average = group.kpis.find((item) => item.metric === "avgPrice");
  const psf = group.kpis.find((item) => item.metric === "avgPsf");
  return group.kpis.flatMap((item) => {
    if (item.metric === "avgPsf" && average) return [];
    return [{ item, ...(item.metric === "avgPrice" && psf ? { sub: psf } : {}) }];
  });
}

export function View({ props, lang }: BlockViewProps<MarketKpisProps>) {
  const text = MARKET_KPIS_TEXT[lang];
  if (props.groups.length === 0) return <p className="text-xs text-muted-foreground">{text.none}</p>;

  return (
    <section aria-label={props.title ?? groupHeading(props.groups[0], lang)} className="@container flex w-full min-w-0 flex-col gap-3">
      {props.title && <p className="pr-9 text-xs font-medium text-foreground max-sm:pr-12">{props.title}</p>}
      {props.groups.map((group, index) => (
        <div key={`${group.name ?? "all"}-${index}`} className="flex flex-col gap-1.5">
          <p className={cn("text-xs text-muted-foreground", index === 0 && !props.title && "pr-9 max-sm:pr-12")}>{groupHeading(group, lang)}</p>
          <div className={GRID}>
            {tiles(group).map(({ item, sub }) => (
              <StatCard
                key={item.metric}
                label={text.metrics[item.metric]}
                value={kpiValueText(item)}
                trend={item.metric === "yoy" ? item.value : undefined}
                sub={item.metric === "yoy" ? text.vsLastYear : sub ? `${text.metrics[sub.metric]}: ${kpiValueText(sub)}` : undefined}
                className={cn(TILE, item.metric === "priceRange" && "col-span-2")}
              />
            ))}
          </div>
        </div>
      ))}

      {props.breakdown && props.breakdown.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium text-foreground">{text.byType}</p>
          <ul className="divide-y rounded-lg border text-xs">
            {props.breakdown.map((row) => (
              <li key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-3 px-2.5 py-1.5">
                <span className="font-medium text-foreground">{row.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {fillText(text.records, { n: row.count.toLocaleString("en-MY") })} · {formatRM(row.avgPrice)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(props.availableFrom || props.link) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          {props.availableFrom && props.availableTo ? <span>{fillText(text.available, { from: formatDate(props.availableFrom), to: formatDate(props.availableTo) })}</span> : <span />}
          {props.link && (
            <Link href={props.link} className="inline-flex h-7 items-center font-medium text-bronze-dark hover:underline max-sm:h-11">
              {text.open} →
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

export function Skeleton(_: BlockSkeletonProps<MarketKpisProps>) {
  return (
    <div aria-busy className="@container flex w-full min-w-0 flex-col gap-1.5">
      <div className="h-3 w-32 animate-pulse rounded bg-muted" />
      <div className={GRID}>
        {Array.from({ length: 4 }, (_, index) => <StatCardSkeleton key={index} />)}
      </div>
    </div>
  );
}
