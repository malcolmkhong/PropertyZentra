"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ListingsChartData = { month: string; count: number }[];

/** Client island: listings added per month (last 12 months). */
export function ListingsChart({ data }: { data: ListingsChartData }) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-sm font-semibold">Listings added per month</h2>
        <span className="text-xs text-muted-foreground">Last 12 months</span>
      </div>
      <div className="mt-3 h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid stroke="#E2E4E5" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={{ stroke: "#E2E4E5" }}
              interval="preserveStartEnd"
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <Tooltip
              formatter={(value) => [
                `${value} ${Number(value) === 1 ? "listing" : "listings"}`,
                "Added",
              ]}
              contentStyle={{
                borderRadius: 8,
                border: "1px solid #E2E4E5",
                boxShadow: "0 4px 16px rgba(37, 43, 48, 0.08)",
                fontSize: 12,
              }}
            />
            <Line
              type="monotone"
              dataKey="count"
              stroke="#A88B63"
              strokeWidth={2}
              dot={{ r: 2.5, fill: "#A88B63", strokeWidth: 0 }}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
