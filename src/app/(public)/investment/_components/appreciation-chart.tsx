"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatRM } from "@/lib/core/format";
import { CHART_TOOLTIP_STYLE, compactAxisNumber } from "@/components/public/chart-style";

export type AppreciationPoint = { year: number; value: number };

/** Projected property value line (bronze) across the holding period. */
export default function AppreciationChart({ data }: { data: AppreciationPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="#E2E4E5" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="year"
          tick={{ fontSize: 11, fill: "#5D666D" }}
          tickLine={false}
          axisLine={{ stroke: "#E2E4E5" }}
          tickFormatter={(v: number) => `Yr ${v}`}
        />
        <YAxis
          domain={["auto", "auto"]}
          tickFormatter={compactAxisNumber}
          tick={{ fontSize: 11, fill: "#5D666D" }}
          tickLine={false}
          axisLine={false}
          width={56}
        />
        <Tooltip
          contentStyle={CHART_TOOLTIP_STYLE}
          formatter={(v) => [formatRM(Number(v)), "Property value"]}
          labelFormatter={(l) => `Year ${l}`}
        />
        <Line
          type="monotone"
          dataKey="value"
          name="Property value"
          stroke="#A88B63"
          strokeWidth={2.5}
          dot={{ r: 2.5, fill: "#A88B63" }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
