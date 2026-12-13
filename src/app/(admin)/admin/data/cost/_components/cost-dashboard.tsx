/**
 * [INPUT]: depends on the owner analytics API and client-safe analytics payload contract
 * [OUTPUT]: exports the CostDashboard client component for /admin/data/cost
 * [POS]: admin cost view; reuses the owner analytics range selector and does not fetch provider secrets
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

export function CostDashboard() {
  const [range, setRange] = useState<AnalyticsRangeKey>("30d");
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

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">AI Cost</h1>
          <p className="text-sm text-muted-foreground">
            Calls, tokens and provider-priced cost from the AI usage ledger. Unpriced calls are shown but not estimated.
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
        <StatCard label="AI calls" icon={Coins} value={usage?.requests ?? "—"} sub={`${usage?.successful ?? 0} succeeded`} />
        <StatCard
          label="Provider cost"
          value={usage?.costUsd === null || usage?.costUsd === undefined ? "—" : formatUsd(usage.costUsd)}
          sub={usage?.pricedRequests ? `${usage.pricedRequests} priced call(s)` : "No priced calls"}
        />
        <StatCard
          label="Tokens"
          value={usage?.totalTokens === null || usage?.totalTokens === undefined ? "—" : formatTokenCount(usage.totalTokens)}
          sub={`${usage?.rowsWithTokenData ?? 0} call(s) with token counts`}
        />
        <StatCard
          label="Unpriced calls"
          value={usage?.unpricedRequests ?? "—"}
          sub="Counted in calls; excluded from cost"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Cost by provider</CardTitle>
          <CardDescription>Provider-priced usage only. No credit estimate is invented for unpriced rows.</CardDescription>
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
                  <TableHead className="text-right">Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(usage?.byProvider ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-4 text-center text-muted-foreground">No AI calls recorded in this range.</TableCell>
                  </TableRow>
                ) : (
                  (usage?.byProvider ?? []).map((provider) => (
                    <TableRow key={provider.providerId}>
                      <TableCell className="font-medium">{provider.providerLabel}</TableCell>
                      <TableCell className="text-right tabular-nums">{provider.requests.toLocaleString("en-MY")}</TableCell>
                      <TableCell className="text-right tabular-nums">{provider.pricedRequests.toLocaleString("en-MY")}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTokenCount(provider.totalTokens)}</TableCell>
                      <TableCell className="text-right tabular-nums">{provider.pricedRequests ? formatUsd(provider.costUsd) : "—"}</TableCell>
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
