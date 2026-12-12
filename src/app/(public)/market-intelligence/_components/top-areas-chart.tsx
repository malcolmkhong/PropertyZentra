"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/components/public/chart-style";

export type AreaPsfPoint = {
  name: string;
  psf: number;
};

/** Axis tick for psf values: "1.2k" above 1,000. */
function compactPsf(value: number): string {
  if (Math.abs(value) >= 1_000) return `${Math.round(value / 100) / 10}k`;
  return `${Math.round(value)}`;
}

/** Bar chart of the top 10 areas by median psf (latest period). */
export default function TopAreasChart({ data }: { data: AreaPsfPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={340}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 8, left: 0 }}>
        <CartesianGrid stroke="#E2E4E5" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="name"
          tick={{ fontSize: 10, fill: "#5D666D" }}
          tickLine={false}
          axisLine={{ stroke: "#E2E4E5" }}
          interval={0}
          angle={-38}
          textAnchor="end"
          height={74}
        />
        <YAxis
          tickFormatter={compactPsf}
          tick={{ fontSize: 11, fill: "#5D666D" }}
          tickLine={false}
          axisLine={false}
          width={44}
        />
        <Tooltip
          contentStyle={CHART_TOOLTIP_STYLE}
          cursor={{ fill: "rgba(168,139,99,0.08)" }}
          formatter={(v) => [`RM ${Number(v).toLocaleString("en-MY")} psf`, "Median psf"]}
        />
        <Bar dataKey="psf" name="Median psf" fill="#A88B63" radius={[3, 3, 0, 0]} maxBarSize={34} />
      </BarChart>
    </ResponsiveContainer>
  );
}
