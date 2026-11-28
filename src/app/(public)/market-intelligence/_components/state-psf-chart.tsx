"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type StatePsfPoint = {
  state: string;
  psf: number;
};

const tooltipStyle = {
  borderRadius: 8,
  border: "1px solid #E2E4E5",
  boxShadow: "0 1px 3px rgba(37,43,48,0.08)",
  fontSize: 12,
} as const;

/** Small horizontal bar chart: median psf by state (latest period). */
export default function StatePsfChart({ data }: { data: StatePsfPoint[] }) {
  // Vertical layout renders the first row at the bottom — pass ascending so the
  // highest psf state appears on top.
  const rows = [...data].sort((a, b) => a.psf - b.psf);
  const height = Math.max(rows.length * 44 + 30, 160);

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 46, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="#E2E4E5" strokeDasharray="3 3" horizontal={false} />
        <XAxis
          type="number"
          tick={{ fontSize: 11, fill: "#5D666D" }}
          tickLine={false}
          axisLine={{ stroke: "#E2E4E5" }}
        />
        <YAxis
          type="category"
          dataKey="state"
          width={104}
          tick={{ fontSize: 12, fill: "#252B30" }}
          tickLine={false}
          axisLine={{ stroke: "#E2E4E5" }}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ fill: "rgba(168,139,99,0.08)" }}
          formatter={(v) => [`RM ${Number(v).toLocaleString("en-MY")} psf`, "Median psf"]}
        />
        <Bar dataKey="psf" name="Median psf" fill="#A88B63" radius={[0, 3, 3, 0]} maxBarSize={20}>
          <LabelList
            dataKey="psf"
            position="right"
            formatter={(v: number) => `RM ${Math.round(v)}`}
            style={{ fill: "#5D666D", fontSize: 11 }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
