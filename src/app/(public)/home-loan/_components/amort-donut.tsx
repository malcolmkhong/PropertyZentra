"use client";

import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatRM } from "@/lib/format";

export type DonutPoint = { name: string; value: number; color: string };

const tooltipStyle = {
  borderRadius: 8,
  border: "1px solid #E2E4E5",
  boxShadow: "0 1px 3px rgba(37,43,48,0.08)",
  fontSize: 12,
} as const;

/** Principal vs total interest split over the full loan tenure. */
export default function AmortDonut({ data }: { data: DonutPoint[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total <= 0) return <div className="h-[240px] rounded-lg bg-muted" />;

  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={62}
          outerRadius={92}
          paddingAngle={2}
          strokeWidth={0}
        >
          {data.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(v, name) => [formatRM(Number(v)), String(name)]}
        />
        <Legend
          verticalAlign="bottom"
          iconType="circle"
          iconSize={9}
          formatter={(value) => <span className="text-xs text-muted-foreground">{value}</span>}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
