"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatRM, formatPeriod } from "@/lib/core/format";
import { CHART_TOOLTIP_STYLE, compactAxisNumber } from "@/components/public/chart-style";

export type NationalPoint = {
  period: string;
  price: number;
  psf: number;
  volume: number;
};

/** National median price line + monthly volume bars over the last 24 periods. */
export default function NationalTrendChart({ data }: { data: NationalPoint[] }) {
  return (
    <div className="space-y-8">
      <div>
        <p className="mb-3 text-sm font-medium text-muted-foreground">Median transacted price (RM per month)</p>
        <ResponsiveContainer width="100%" height={250}>
          <LineChart data={data} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#E2E4E5" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="period"
              tickFormatter={(period: string) => formatPeriod(period, { short: true })}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={{ stroke: "#E2E4E5" }}
              minTickGap={18}
            />
            <YAxis
              domain={["auto", "auto"]}
              tickFormatter={compactAxisNumber}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <Tooltip
              contentStyle={CHART_TOOLTIP_STYLE}
              formatter={(v) => [formatRM(Number(v)), "Median price"]}
              labelFormatter={(label) => formatPeriod(String(label))}
            />
            <Line
              type="monotone"
              dataKey="price"
              name="Median price"
              stroke="#A88B63"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div>
        <p className="mb-3 text-sm font-medium text-muted-foreground">Monthly transaction volume (records)</p>
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={data} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#E2E4E5" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="period"
              tickFormatter={(period: string) => formatPeriod(period, { short: true })}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={{ stroke: "#E2E4E5" }}
              minTickGap={18}
            />
            <YAxis
              tickFormatter={compactAxisNumber}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <Tooltip
              contentStyle={CHART_TOOLTIP_STYLE}
              cursor={{ fill: "rgba(168,139,99,0.08)" }}
              formatter={(v) => [`${Number(v).toLocaleString("en-MY")} transactions`, "Volume"]}
              labelFormatter={(label) => formatPeriod(String(label))}
            />
            <Bar dataKey="volume" name="Volume" fill="#C9B394" radius={[3, 3, 0, 0]} maxBarSize={26} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
