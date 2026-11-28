"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatRM } from "@/lib/format";

export type BuyRentPoint = { year: number; buy: number; rent: number };

const tooltipStyle = {
  borderRadius: 8,
  border: "1px solid #E2E4E5",
  boxShadow: "0 1px 3px rgba(37,43,48,0.08)",
  fontSize: 12,
} as const;

function compact(v: number): string {
  const sign = v < 0 ? "-" : "";
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${Math.round(abs)}`;
}

/** Cumulative cost: buying (bronze) vs renting (charcoal) over the comparison window. */
export default function BuyRentChart({ data }: { data: BuyRentPoint[] }) {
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
          tickFormatter={compact}
          tick={{ fontSize: 11, fill: "#5D666D" }}
          tickLine={false}
          axisLine={false}
          width={56}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(v, name) => [
            `RM ${Number(v).toLocaleString("en-MY")}`,
            name === "buy" ? "Buying (cumulative)" : "Renting (cumulative)",
          ]}
          labelFormatter={(l) => `Year ${l}`}
        />
        <Line
          type="monotone"
          dataKey="buy"
          name="buy"
          stroke="#A88B63"
          strokeWidth={2.5}
          dot={{ r: 2.5, fill: "#A88B63" }}
        />
        <Line
          type="monotone"
          dataKey="rent"
          name="rent"
          stroke="#3C454D"
          strokeWidth={2.5}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
