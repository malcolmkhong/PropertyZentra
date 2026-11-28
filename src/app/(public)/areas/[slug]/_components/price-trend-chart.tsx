"use client";

import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";

export type TrendPoint = { label: string; psf: number };

/**
 * Median-psf trend line (bronze) for an area over the last 12 monthly periods.
 */
export function PriceTrendChart({ points }: { points: TrendPoint[] }) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 10, right: 16, bottom: 4, left: 4 }}>
            <CartesianGrid stroke="#E2E4E5" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "#5D666D", fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: "#E2E4E5" }}
              interval="preserveStartEnd"
              minTickGap={16}
            />
            <YAxis
              tick={{ fill: "#5D666D", fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={44}
              domain={["auto", "auto"]}
              tickFormatter={(v: number) => `${Math.round(v)}`}
            />
            <Tooltip
              formatter={(value) => [`RM ${Math.round(Number(value)).toLocaleString("en-MY")} psf`, "Median psf"]}
              contentStyle={{
                borderRadius: 8,
                border: "1px solid #E2E4E5",
                fontSize: 12,
                boxShadow: "0 4px 12px rgba(37,43,48,0.08)",
              }}
              labelStyle={{ color: "#252B30", fontWeight: 600 }}
            />
            <Line
              type="monotone"
              dataKey="psf"
              name="Median psf"
              stroke="#A88B63"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: "#A88B63" }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Sample market data for demonstration — connect NAPIC/JPPH sources in Admin for live data.
      </p>
    </div>
  );
}
