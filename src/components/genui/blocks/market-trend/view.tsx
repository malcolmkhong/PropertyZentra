"use client";

/**
 * market-trend view: the metric switch (median price / psf / transactions), the trend chart
 * (180 px narrow, 220 px regular, 260 px wide / Expand) and a legend with each series' latest value,
 * then a link to the market intelligence page. The metric is saved with the block (`metric` state);
 * a single-series chart offers 6 / 12 / 24 months, re-read without the AI (`period` rerun).
 */
import { useState } from "react";
import Link from "next/link";
import { fillText } from "@/lib/chat/chat-i18n";
import { formatPeriod } from "@/lib/core/format";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { outcomeErrorText } from "../action-form/outcome";
import { MARKET_TREND_TEXT, TREND_METRICS, TREND_PERIODS, trendHeading, trendValueText, type MarketTrendProps, type MarketTrendState, type TrendMetric } from "./spec";
import { SERIES_COLORS, TrendChart } from "./trend-chart";

const CHART_HEIGHT = "h-[180px] @[420px]:h-[220px] @[600px]:h-[260px]";

/** The metric a block shows: the user's switch (state), else the presented one. */
const shownMetric = (props: Pick<MarketTrendProps, "metric">, state: MarketTrendState | null | undefined): TrendMetric => state?.metric ?? props.metric;

export function View({ props, state, lang, expanded, readOnly, onAction }: BlockViewProps<MarketTrendProps, MarketTrendState>) {
  const text = MARKET_TREND_TEXT[lang];
  // the block's state is the source (the switch updates it at once, optimistically)
  const metric = shownMetric(props, state);
  const [periodBusy, setPeriodBusy] = useState(false);
  const [periodError, setPeriodError] = useState<string | null>(null);
  if (props.series.length === 0) return <p className="text-xs text-muted-foreground">{text.none}</p>;

  const heading = trendHeading(props, metric, lang);
  const choose = (next: TrendMetric) => void onAction("metric", { metric: next });
  // a merged chart (several look-ups) has one stored source: only a single-series chart can be re-read
  const canChangePeriod = !readOnly && props.series.length === 1;
  const choosePeriod = async (months: number) => {
    setPeriodBusy(true);
    try {
      const outcome = await onAction("period", { months });
      setPeriodError(outcomeErrorText(outcome, lang));
      // the re-read block comes back with the presented metric: keep the one the user was looking at
      const reread = outcome.ok ? outcome.block : undefined;
      if (reread && shownMetric(reread.props as MarketTrendProps, reread.state as MarketTrendState | null) !== metric) await onAction("metric", { metric });
    } finally {
      setPeriodBusy(false);
    }
  };

  return (
    <section aria-label={heading} className="@container flex w-full min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pr-9 max-sm:pr-12">
        <p className="text-xs font-medium text-foreground">{heading}</p>
        <div role="group" aria-label={heading} className="inline-flex rounded-md border p-0.5">
          {TREND_METRICS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={metric === key}
              title={fillText(text.switchTo, { metric: text.metrics[key] })}
              onClick={() => choose(key)}
              className={cn(
                "h-7 rounded px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground max-sm:h-11 max-sm:px-3",
                metric === key && "bg-muted text-bronze-dark",
              )}
            >
              {text.metrics[key]}
            </button>
          ))}
        </div>
      </div>

      {canChangePeriod && (
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label={text.periodLabel} className="inline-flex rounded-md border p-0.5">
            {TREND_PERIODS.map((months) => (
              <button
                key={months}
                type="button"
                disabled={periodBusy}
                aria-pressed={props.months === months}
                onClick={() => void choosePeriod(months)}
                className={cn(
                  "h-7 rounded px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60 max-sm:h-11 max-sm:px-3",
                  props.months === months && "bg-muted text-bronze-dark",
                )}
              >
                {fillText(text.period, { n: months })}
              </button>
            ))}
          </div>
          {periodError && <span role="alert" className="text-[11px] text-destructive">{periodError}</span>}
        </div>
      )}

      <TrendChart series={props.series} metric={metric} label={heading} className={cn("w-full", expanded ? "h-[260px]" : CHART_HEIGHT)} />

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {props.series.map((series, index) => {
          const latest = series.points[series.points.length - 1];
          return (
            <li key={`${series.scope}-${series.scopeValue}`} className="inline-flex min-w-0 items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }} aria-hidden />
              <span className="font-medium text-foreground">{series.name}</span>
              <span className="tabular-nums">{trendValueText(metric, latest)} · {formatPeriod(latest.period, { short: true })}</span>
            </li>
          );
        })}
      </ul>

      {(props.hiddenSeries || props.link) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          {props.hiddenSeries ? <span>{fillText(text.more, { n: props.hiddenSeries })}</span> : <span />}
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

export function Skeleton(_: BlockSkeletonProps<MarketTrendProps>) {
  return (
    <div aria-busy className="@container flex w-full min-w-0 flex-col gap-2">
      <div className="h-3 w-40 animate-pulse rounded bg-muted" />
      <div className={cn("w-full animate-pulse rounded-lg bg-muted/60", CHART_HEIGHT)} />
      <div className="h-3 w-56 animate-pulse rounded bg-muted" />
    </div>
  );
}
