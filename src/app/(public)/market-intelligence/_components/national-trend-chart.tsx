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
import { formatRM } from "@/lib/format";

export type NationalPoint = {
  period: string;
  price: number;
  psf: number;
  volume: number;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function periodLabel(p: string): string {
  const [y, m] = p.split("-");
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${MONTHS[idx]} ${y.slice(2)}` : p;
}

function fullPeriod(p: string): string {
  const [y, m] = p.split("-");
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${MONTHS[idx]} ${y}` : p;
}

function compact(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}m`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1_000)}k`;
  return `${Math.round(v)}`;
}

const tooltipStyle = {
  borderRadius: 8,
  border: "1px solid #E2E4E5",
  boxShadow: "0 1px 3px rgba(37,43,48,0.08)",
  fontSize: 12,
} as const;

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
              tickFormatter={periodLabel}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={{ stroke: "#E2E4E5" }}
              minTickGap={18}
            />
            <YAxis
              domain={["auto", "auto"]}
              tickFormatter={compact}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v) => [formatRM(Number(v)), "Median price"]}
              labelFormatter={(l) => fullPeriod(String(l))}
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
              tickFormatter={periodLabel}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={{ stroke: "#E2E4E5" }}
              minTickGap={18}
            />
            <YAxis
              tickFormatter={compact}
              tick={{ fontSize: 11, fill: "#5D666D" }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ fill: "rgba(168,139,99,0.08)" }}
              formatter={(v) => [`${Number(v).toLocaleString("en-MY")} transactions`, "Volume"]}
              labelFormatter={(l) => fullPeriod(String(l))}
            />
            <Bar dataKey="volume" name="Volume" fill="#C9B394" radius={[3, 3, 0, 0]} maxBarSize={26} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
