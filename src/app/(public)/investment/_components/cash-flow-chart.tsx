"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_TOOLTIP_STYLE, compactAxisNumber } from "@/components/public/chart-style";

export type CashFlowPoint = { year: number; annual: number; cumulative: number };

/** Annual and cumulative cash flow over the projection window. */
export default function CashFlowChart({ data }: { data: CashFlowPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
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
          tickFormatter={compactAxisNumber}
          tick={{ fontSize: 11, fill: "#5D666D" }}
          tickLine={false}
          axisLine={false}
          width={56}
        />
        <Tooltip
          contentStyle={CHART_TOOLTIP_STYLE}
          formatter={(v, name) => [
            `RM ${Number(v).toLocaleString("en-MY")}`,
            name === "annual" ? "Annual cash flow" : "Cumulative",
          ]}
          labelFormatter={(l) => `Year ${l}`}
        />
        <Line
          type="monotone"
          dataKey="annual"
          name="annual"
          stroke="#A88B63"
          strokeWidth={2}
          dot={{ r: 2.5, fill: "#A88B63" }}
        />
        <Line
          type="monotone"
          dataKey="cumulative"
          name="cumulative"
          stroke="#3C454D"
          strokeWidth={2}
          strokeDasharray="5 3"
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
