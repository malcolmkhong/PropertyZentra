"use client";

/**
 * Multi-series monthly market chart in the style of the site's market charts (MarketTrendChart on
 * the home page, NationalTrendChart on /market-intelligence): bronze line / soft area fill for one
 * series, one line per series otherwise; same grid, axis ticks, period labels and tooltip box.
 */
import { useId } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/components/public/chart-style";
import { formatPeriod } from "@/lib/core/format";
import { trendAxisFormatter, trendValue, trendValueText, type TrendMetric, type TrendSeries } from "./spec";

/** Series colours: the site's bronze first, then its charcoal and the lighter bronzes. */
export const SERIES_COLORS = ["#A88B63", "#3C454D", "#C9B394", "#8A6D3B", "#5D666D", "#D4C2A6"] as const;
/** Lines after the third get a dash so neighbouring colours stay apart. */
const SERIES_DASHES = [undefined, undefined, undefined, "6 3", "2 3", "8 3 2 3"] as const;

type Row = { period: string } & Record<string, number | string | undefined>;

/** One row per period (oldest → newest) with each series' value under s0, s1, … */
function chartRows(series: TrendSeries[], metric: TrendMetric): Row[] {
  const periods = [...new Set(series.flatMap((one) => one.points.map((point) => point.period)))].sort();
  return periods.map((period) => {
    const row: Row = { period };
    series.forEach((one, index) => {
      const point = one.points.find((candidate) => candidate.period === period);
      if (point) row[`s${index}`] = trendValue(metric, point);
    });
    return row;
  });
}

export function TrendChart({ series, metric, label, className }: { series: TrendSeries[]; metric: TrendMetric; label: string; className?: string }) {
  const fillId = `genui-trend-fill-${useId().replace(/:/g, "")}`;
  const rows = chartRows(series, metric);
  // ticks precise enough to differ ("1.05m", "1.10m"), from the values drawn
  const axisTick = trendAxisFormatter(metric, series.flatMap((one) => one.points.map((point) => trendValue(metric, point))));
  const single = series.length === 1;
  const valueText = (value: number) => trendValueText(metric, { period: "", medianPrice: value, medianPsf: value, volume: value });

  return (
    <div className={className} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          {single && (
            <defs>
              <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES_COLORS[0]} stopOpacity={0.25} />
                <stop offset="100%" stopColor={SERIES_COLORS[0]} stopOpacity={0.02} />
              </linearGradient>
            </defs>
          )}
          <CartesianGrid stroke="#E2E4E5" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="period"
            tickFormatter={(period: string) => formatPeriod(period, { short: true })}
            tick={{ fontSize: 11, fill: "#5D666D" }}
            tickLine={false}
            axisLine={{ stroke: "#E2E4E5" }}
            minTickGap={24}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={["auto", "auto"]}
            tickFormatter={axisTick}
            tick={{ fontSize: 11, fill: "#5D666D" }}
            tickLine={false}
            axisLine={false}
            width={metric === "psf" ? 40 : 48}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            cursor={{ stroke: "#C9B394", strokeDasharray: "3 3" }}
            formatter={(value, name) => [valueText(Number(value)), String(name)]}
            labelFormatter={(period) => formatPeriod(String(period))}
          />
          {series.map((one, index) =>
            single ? (
              <Area
                key={`${one.scope}-${one.scopeValue}`}
                type="monotone"
                dataKey={`s${index}`}
                name={one.name}
                stroke={SERIES_COLORS[0]}
                strokeWidth={2}
                fill={`url(#${fillId})`}
                activeDot={{ r: 4, fill: SERIES_COLORS[0], stroke: "#ffffff" }}
              />
            ) : (
              <Line
                key={`${one.scope}-${one.scopeValue}`}
                type="monotone"
                dataKey={`s${index}`}
                name={one.name}
                stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
                strokeDasharray={SERIES_DASHES[index % SERIES_DASHES.length]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
                connectNulls
              />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
