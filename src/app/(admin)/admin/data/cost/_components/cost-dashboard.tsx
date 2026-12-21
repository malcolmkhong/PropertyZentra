/**
 * [INPUT]: depends on the owner analytics API and client-safe analytics payload contract
 * [OUTPUT]: exports the CostDashboard client component for /admin/data/cost
 * [POS]: admin cost view; shows messages, provider-priced USD and RM-estimated cost, cached tokens, model split and trend
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useCallback, useEffect, useState } from "react";
import { Coins, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDateTime, formatTokenCount, formatUsd } from "@/lib/core/format";
import { StatCard } from "@/components/shared/stat-card";
import {
  ANALYTICS_RANGE_KEYS,
  type AnalyticsRangeKey,
  type OwnerAnalytics,
} from "@/features/owner-analytics/types";

const RANGE_LABELS: Record<AnalyticsRangeKey, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

function formatMyrCost(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  return amount < 0.01 ? `RM ${amount.toFixed(4)}` : `RM ${amount.toFixed(2)}`;
}

export function CostDashboard() {
  const [range, setRange] = useState<AnalyticsRangeKey>("30d");
  const [trendMode, setTrendMode] = useState<"daily" | "monthly">("daily");
  const [data, setData] = useState<OwnerAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (key: AnalyticsRangeKey) => {
    setLoading(true);
    try {
      setData(await apiJson<OwnerAnalytics>(`/api/admin/data/analytics?range=${key}`));
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load AI cost"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(range); }, [load, range]);

  const usage = data?.usage;
  const rate = usage?.usdToMyr ?? null;
  const trend = trendMode === "daily" ? (usage?.dailyTrend ?? []).slice(-60) : (usage?.monthlyTrend ?? []);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">AI Cost</h1>
          <p className="text-sm text-muted-foreground">
            Calls, messages, cached tokens and provider-priced cost from the AI usage ledger. RM estimates use the configured USD→MYR rate.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={range} onValueChange={(value) => setRange(value as AnalyticsRangeKey)}>
            <SelectTrigger className="w-[180px]" aria-label="Reporting range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ANALYTICS_RANGE_KEYS.map((key) => (
                <SelectItem key={key} value={key}>{RANGE_LABELS[key]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => void load(range)} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="AI calls" icon={Coins} value={usage?.requests ?? "—"} sub={`${usage?.successful ?? 0} succeeded · ${usage?.errors ?? 0} failed`} />
        <StatCard label="Messages" value={usage?.messages ?? "—"} sub="Assistant chat replies in range" />
        <StatCard
          label="Provider cost"
          value={usage?.costUsd === null || usage?.costUsd === undefined ? "—" : formatUsd(usage.costUsd)}
          sub={usage?.pricedRequests ? `${usage.pricedRequests} priced call(s)` : "No priced calls"}
        />
        <StatCard
          label="RM estimate"
          value={formatMyrCost(usage?.costMyr)}
          sub={rate ? `At RM ${rate.toFixed(2)} per USD` : "USD→MYR rate unavailable"}
        />
        <StatCard
          label="Tokens"
          value={usage?.totalTokens === null || usage?.totalTokens === undefined ? "—" : formatTokenCount(usage.totalTokens)}
          sub={`${usage?.rowsWithTokenData ?? 0} call(s) with token counts`}
        />
        <StatCard
          label="Cached tokens"
          value={usage?.cachedTokens === null || usage?.cachedTokens === undefined ? "—" : formatTokenCount(usage.cachedTokens)}
          sub={`${usage?.rowsWithCachedTokenData ?? 0} call(s) reported cache usage`}
        />
        <StatCard
          label="Unpriced calls"
          value={usage?.unpricedRequests ?? "—"}
          sub="Counted in calls; excluded from cost"
        />
        <StatCard
          label="Token split"
          value={usage?.promptTokens === null || usage?.promptTokens === undefined ? "—" : formatTokenCount(usage.promptTokens)}
          sub={usage?.completionTokens === null || usage?.completionTokens === undefined ? "Completion tokens unavailable" : `${formatTokenCount(usage.completionTokens)} completion tokens`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Cost by provider</CardTitle>
          <CardDescription>Provider-priced usage only. RM estimate uses the same priced rows; unpriced calls are never guessed.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">Priced</TableHead>
                  <TableHead className="text-right">Tokens</TableHead>
                  <TableHead className="text-right">Cached</TableHead>
                  <TableHead className="text-right">Cost (USD)</TableHead>
                  <TableHead className="text-right">Estimate (RM)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(usage?.byProvider ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-4 text-center text-muted-foreground">No AI calls recorded in this range.</TableCell>
                  </TableRow>
                ) : (
                  (usage?.byProvider ?? []).map((provider) => (
                    <TableRow key={provider.providerId}>
                      <TableCell className="font-medium">{provider.providerLabel}</TableCell>
                      <TableCell className="text-right tabular-nums">{provider.requests.toLocaleString("en-MY")}</TableCell>
                      <TableCell className="text-right tabular-nums">{provider.pricedRequests.toLocaleString("en-MY")}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTokenCount(provider.totalTokens)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTokenCount(provider.cachedTokens)}</TableCell>
                      <TableCell className="text-right tabular-nums">{provider.pricedRequests ? formatUsd(provider.costUsd) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{provider.pricedRequests && rate ? formatMyrCost(provider.costUsd * rate) : "—"}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cost by model</CardTitle>
          <CardDescription>Provider and model split from the same usage ledger rows.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">Priced</TableHead>
                  <TableHead className="text-right">Tokens</TableHead>
                  <TableHead className="text-right">Cached</TableHead>
                  <TableHead className="text-right">Cost (USD)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(usage?.byModel ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-4 text-center text-muted-foreground">No model usage in this range.</TableCell>
                  </TableRow>
                ) : (
                  (usage?.byModel ?? []).map((entry) => (
                    <TableRow key={`${entry.providerId}:${entry.model}`}>
                      <TableCell>{entry.providerLabel}</TableCell>
                      <TableCell className="max-w-[260px] truncate">{entry.model}</TableCell>
                      <TableCell className="text-right tabular-nums">{entry.requests.toLocaleString("en-MY")}</TableCell>
                      <TableCell className="text-right tabular-nums">{entry.pricedRequests.toLocaleString("en-MY")}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTokenCount(entry.totalTokens)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTokenCount(entry.cachedTokens)}</TableCell>
                      <TableCell className="text-right tabular-nums">{entry.pricedRequests ? formatUsd(entry.costUsd) : "—"}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div>
            <CardTitle>Usage trend</CardTitle>
            <CardDescription>Daily buckets use Malaysia dates. Monthly buckets use Malaysia calendar months.</CardDescription>
          </div>
          <select
            className="h-9 rounded-md border bg-background px-3 text-sm"
            value={trendMode}
            onChange={(event) => setTrendMode(event.target.value as "daily" | "monthly")}
            aria-label="Trend granularity"
          >
            <option value="daily">Daily</option>
            <option value="monthly">Monthly</option>
          </select>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{trendMode === "daily" ? "Day" : "Month"}</TableHead>
                  <TableHead className="text-right">Calls</TableHead>
                  <TableHead className="text-right">Tokens</TableHead>
                  <TableHead className="text-right">Cost (USD)</TableHead>
                  <TableHead className="text-right">Estimate (RM)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trend.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-4 text-center text-muted-foreground">No trend data in this range.</TableCell>
                  </TableRow>
                ) : (
                  trend.map((point) => (
                    <TableRow key={point.bucket}>
                      <TableCell className="font-medium">{point.bucket}</TableCell>
                      <TableCell className="text-right tabular-nums">{point.requests.toLocaleString("en-MY")}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTokenCount(point.totalTokens)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatUsd(point.costUsd)}</TableCell>
                      <TableCell className="text-right tabular-nums">{rate ? formatMyrCost(point.costUsd * rate) : "—"}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent usage entries</CardTitle>
          <CardDescription>Latest ledger rows. Provider cost is shown only when the ledger marked pricing as known.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Operation</TableHead>
                  <TableHead className="text-right">Tokens</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(usage?.recent ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-4 text-center text-muted-foreground">No usage entries in this range.</TableCell>
                  </TableRow>
                ) : (
                  (usage?.recent ?? []).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>{formatDateTime(row.createdAt)}</TableCell>
                      <TableCell>{row.providerLabel}</TableCell>
                      <TableCell className="max-w-[220px] truncate">{row.model}</TableCell>
                      <TableCell>{row.operation}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.totalTokens === null ? "—" : formatTokenCount(row.totalTokens)}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.costUsd === null ? "—" : formatUsd(row.costUsd)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
