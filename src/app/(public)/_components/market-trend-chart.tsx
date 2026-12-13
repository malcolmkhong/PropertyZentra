"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatRM, formatPeriod } from "@/lib/core/format";
import { CHART_TOOLTIP_STYLE, compactAxisNumber } from "@/components/public/chart-style";

export type MarketTrendPoint = {
  period: string; // "2025-01"
  value: number; // median price in RM
};

/** National median price trend — bronze area chart over the passed periods (oldest to newest). */
export function MarketTrendChart({ data, className }: { data: MarketTrendPoint[]; className?: string }) {
  if (!data.length) {
    return (
      <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        No market trend data available.
      </div>
    );
  }

  return (
    <div
      className={className}
      role="img"
      aria-label="National median property price trend for the last 12 months"
    >
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="propertyzentra-market-trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A88B63" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#A88B63" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#E2E4E5" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="period"
            tickFormatter={(period: string) => formatPeriod(period, { short: true })}
            tick={{ fontSize: 11, fill: "#5D666D" }}
            tickLine={false}
            axisLine={{ stroke: "#E2E4E5" }}
            minTickGap={18}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={["auto", "auto"]}
            tickFormatter={compactAxisNumber}
            tick={{ fontSize: 11, fill: "#5D666D" }}
            tickLine={false}
            axisLine={false}
            width={52}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            cursor={{ stroke: "#C9B394", strokeDasharray: "3 3" }}
            formatter={(v) => [formatRM(Number(v)), "Median price"]}
            labelFormatter={(label) => formatPeriod(String(label))}
          />
          <Area
            type="monotone"
            dataKey="value"
            name="Median price"
            stroke="#A88B63"
            strokeWidth={2}
            fill="url(#propertyzentra-market-trend-fill)"
            activeDot={{ r: 4, fill: "#A88B63", stroke: "#ffffff" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
