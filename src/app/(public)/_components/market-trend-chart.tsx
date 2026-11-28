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
import { formatRM } from "@/lib/format";

export type MarketTrendPoint = {
  period: string; // "2025-01"
  value: number; // median price in RM
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function periodLabel(p: string): string {
  const [y, m] = p.split("-");
  const idx = Number(m) - 1;
  return y && idx >= 0 && idx < 12 ? `${MONTHS[idx]} ${y.slice(2)}` : p;
}

function fullPeriod(p: string): string {
  const [y, m] = p.split("-");
  const idx = Number(m) - 1;
  return y && idx >= 0 && idx < 12 ? `${MONTHS[idx]} ${y}` : p;
}

function compact(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}m`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)}k`;
  return `${Math.round(v)}`;
}

const tooltipStyle = {
  borderRadius: 8,
  border: "1px solid #E2E4E5",
  boxShadow: "0 1px 3px rgba(37,43,48,0.08)",
  fontSize: 12,
} as const;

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
            <linearGradient id="rumahiq-market-trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A88B63" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#A88B63" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#E2E4E5" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="period"
            tickFormatter={periodLabel}
            tick={{ fontSize: 11, fill: "#5D666D" }}
            tickLine={false}
            axisLine={{ stroke: "#E2E4E5" }}
            minTickGap={18}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={["auto", "auto"]}
            tickFormatter={compact}
            tick={{ fontSize: 11, fill: "#5D666D" }}
            tickLine={false}
            axisLine={false}
            width={52}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={{ stroke: "#C9B394", strokeDasharray: "3 3" }}
            formatter={(v) => [formatRM(Number(v)), "Median price"]}
            labelFormatter={(l) => fullPeriod(String(l))}
          />
          <Area
            type="monotone"
            dataKey="value"
            name="Median price"
            stroke="#A88B63"
            strokeWidth={2}
            fill="url(#rumahiq-market-trend-fill)"
            activeDot={{ r: 4, fill: "#A88B63", stroke: "#ffffff" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
