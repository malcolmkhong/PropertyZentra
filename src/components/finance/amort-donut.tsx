"use client";

import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatRM } from "@/lib/core/format";
import { CHART_TOOLTIP_STYLE } from "@/components/public/chart-style";

export type DonutPoint = { name: string; value: number; color: string };

/** Principal vs total interest split over the full loan tenure (240 px on the page; the chat block passes a smaller height). */
export default function AmortDonut({ data, height = 240 }: { data: DonutPoint[]; height?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total <= 0) return <div className="rounded-lg bg-muted" style={{ height }} />;
  const scale = height / 240;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={Math.round(62 * scale)}
          outerRadius={Math.round(92 * scale)}
          paddingAngle={2}
          strokeWidth={0}
        >
          {data.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={CHART_TOOLTIP_STYLE}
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
