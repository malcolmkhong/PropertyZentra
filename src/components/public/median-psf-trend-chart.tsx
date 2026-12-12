"use client";

import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { formatPsf } from "@/lib/core/format";

export type MedianPsfPoint = { label: string; psf: number };

/**
 * Median-psf trend line (bronze) over the last monthly periods, used on the area and
 * project detail pages. With `title` the card gets a heading row and a shorter plot.
 */
export function MedianPsfTrendChart({ points, title }: { points: MedianPsfPoint[]; title?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      {title && (
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-medium text-foreground">{title}</h3>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-bronze" aria-hidden />
            RM psf
          </span>
        </div>
      )}
      <div className={title ? "h-56 w-full" : "h-64 w-full"}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: title ? 6 : 10, right: 16, bottom: 4, left: 4 }}>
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
              tickFormatter={(value: number) => `${Math.round(value)}`}
            />
            <Tooltip
              formatter={(value) => [formatPsf(Number(value)), "Median psf"]}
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
