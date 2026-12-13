"use client";

/**
 * [INPUT]: depends on GET /api/admin/data/analytics and the payload contract in @/features/owner-analytics/types
 * [OUTPUT]: exports the OwnerAnalyticsDashboard component
 * [POS]: the whole owner analytics screen; it reads the analytics API and renders cards and tables, never a chart
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Coins, Database, Loader2, RefreshCw, Sparkles, Users } from "lucide-react";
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
import { formatDateTime, formatTokenCount, formatUsd, labelize } from "@/lib/core/format";
import { StatCard } from "@/components/shared/stat-card";
import {
  ANALYTICS_RANGE_KEYS,
  type AnalyticsRangeKey,
  type CountBucket,
  type OwnerAnalytics,
} from "@/features/owner-analytics/types";

const RANGE_LABELS: Record<AnalyticsRangeKey, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

/** A labelled count list rendered as a two-column table. */
function BucketTable({ title, rows, empty }: { title: string; rows: CountBucket[]; empty: string }) {
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{title}</TableHead>
            <TableHead className="text-right">Count</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={2} className="py-4 text-center text-muted-foreground">{empty}</TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell className="font-medium">{labelize(row.key)}</TableCell>
                <TableCell className="text-right tabular-nums">{row.count.toLocaleString("en-MY")}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export function OwnerAnalyticsDashboard() {
  const [range, setRange] = useState<AnalyticsRangeKey>("30d");
  const [data, setData] = useState<OwnerAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (key: AnalyticsRangeKey) => {
    setLoading(true);
    try {
      const payload = await apiJson<OwnerAnalytics>(`/api/admin/data/analytics?range=${key}`);
      setData(payload);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load owner analytics"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(range); }, [load, range]);

  const usage = data?.usage;
  const accounts = data?.accounts;
  const memory = data?.memory;
  const knowledge = data?.knowledge;

  const usageGrowth = useMemo(() => {
    const current = usage?.requests;
    const previous = data?.previous?.requests;
    if (current === null || current === undefined || previous === null || previous === undefined || previous === 0) return null;
    return ((current - previous) / previous) * 100;
  }, [usage?.requests, data?.previous?.requests]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Owner Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Platform counters read from the live database. Metrics without a reliable source stay blank.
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

      {data && data.warnings.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4" />
            Metrics with no reliable source
          </p>
          <ul className="mt-1 list-disc pl-5">
            {data.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="AI calls"
          icon={Sparkles}
          value={usage?.requests ?? "—"}
          sub={usage?.available === false ? usage.note ?? "Unavailable" : `${usage?.successful ?? 0} succeeded · ${usage?.errors ?? 0} failed`}
          trend={usageGrowth}
        />
        <StatCard
          label="AI cost"
          icon={Coins}
          value={usage?.costUsd === null || usage?.costUsd === undefined ? "—" : formatUsd(usage.costUsd)}
          sub={usage?.unpricedRequests ? `${usage.unpricedRequests} call(s) unpriced` : "Provider-priced calls only"}
        />
        <StatCard
          label="Accounts"
          icon={Users}
          value={accounts?.users ?? "—"}
          sub={accounts?.usersNewInRange === null || accounts?.usersNewInRange === undefined ? "New accounts unavailable" : `${accounts.usersNewInRange} new in range`}
        />
        <StatCard
          label="Listings"
          icon={Database}
          value={accounts?.properties ?? "—"}
          sub={accounts?.propertiesNewInRange === null || accounts?.propertiesNewInRange === undefined ? "New listings unavailable" : `${accounts.propertiesNewInRange} new in range`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>AI usage</CardTitle>
          <CardDescription>
            Calls, tokens and cost recorded in the usage ledger for {data ? RANGE_LABELS[data.range.key] : "the range"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Tokens" value={usage?.totalTokens === null || usage?.totalTokens === undefined ? "—" : formatTokenCount(usage.totalTokens)} sub={usage?.rowsWithTokenData === null || usage?.rowsWithTokenData === undefined ? "Token counts unavailable" : `${usage.rowsWithTokenData} call(s) with token counts`} />
            <StatCard label="Prompt tokens" value={usage?.promptTokens === null || usage?.promptTokens === undefined ? "—" : formatTokenCount(usage.promptTokens)} sub="Input side" />
            <StatCard label="Completion tokens" value={usage?.completionTokens === null || usage?.completionTokens === undefined ? "—" : formatTokenCount(usage.completionTokens)} sub="Output side" />
            <StatCard label="Average duration" value={usage?.averageDurationMs === null || usage?.averageDurationMs === undefined ? "—" : `${Math.round(usage.averageDurationMs)} ms`} sub="Per recorded call" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Provider</TableHead>
                    <TableHead className="text-right">Calls</TableHead>
                    <TableHead className="text-right">Tokens</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(usage?.byProvider ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-4 text-center text-muted-foreground">No AI calls recorded in this range.</TableCell>
                    </TableRow>
                  ) : (
                    (usage?.byProvider ?? []).map((provider) => (
                      <TableRow key={provider.providerId}>
                        <TableCell className="font-medium">{provider.providerLabel}</TableCell>
                        <TableCell className="text-right tabular-nums">{provider.requests.toLocaleString("en-MY")}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatTokenCount(provider.totalTokens)}</TableCell>
                        <TableCell className="text-right tabular-nums">{provider.pricedRequests ? formatUsd(provider.costUsd) : "—"}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Recent call</TableHead>
                    <TableHead>Model</TableHead>
                    <TableHead className="text-right">Tokens</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(usage?.recent ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-4 text-center text-muted-foreground">No recent calls.</TableCell>
                    </TableRow>
                  ) : (
                    (usage?.recent ?? []).map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <span className="block font-medium">{row.providerLabel}</span>
                          <span className="block text-xs text-muted-foreground">{formatDateTime(row.createdAt)} · {row.status}</span>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{row.model}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.totalTokens === null ? "—" : formatTokenCount(row.totalTokens)}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.costUsd === null ? "—" : formatUsd(row.costUsd)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Accounts and listings</CardTitle>
            <CardDescription>Role and status splits of the User and Property tables.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <BucketTable title="Users by role" rows={accounts?.usersByRole ?? []} empty="No user rows." />
            <BucketTable title="Listings by status" rows={accounts?.propertiesByStatus ?? []} empty="No property rows." />
            <BucketTable title="Listings by type" rows={accounts?.propertiesByListingType ?? []} empty="No property rows." />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Memory</CardTitle>
            <CardDescription>
              Facts in the AiMemory table and the writes recorded in the AiMemoryEvent audit trail.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <StatCard label="Facts" value={memory?.facts ?? "—"} sub={memory?.available === false ? memory.note ?? "Unavailable" : "Stored facts"} />
              <StatCard label="Writes" value={memory?.writes ?? "—"} sub="Events in range" />
              <StatCard label="Reads" value="—" sub="Not recorded by the platform" />
            </div>
            <BucketTable title="Memory events by action" rows={memory?.eventsByAction ?? []} empty="No memory events." />
            <BucketTable title="Facts by namespace" rows={memory?.factsByNamespace ?? []} empty="No memory facts." />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Knowledge base</CardTitle>
          <CardDescription>
            Documents and chunks in the KbDocument and KbChunk tables, plus the KbChange history.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <StatCard label="Documents" value={knowledge?.documents ?? "—"} sub={knowledge?.available === false ? knowledge.note ?? "Unavailable" : "All documents"} />
            <StatCard label="Chunks" value={knowledge?.chunks ?? "—"} sub="Indexed chunks" />
            <StatCard label="Changes" value={knowledge?.changes ?? "—"} sub="Recorded edits" />
            <StatCard label="Retrievals" value="—" sub="Not recorded by the platform" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <BucketTable title="Documents by status" rows={knowledge?.documentsByStatus ?? []} empty="No knowledge documents." />
            <BucketTable title="Changes by action" rows={knowledge?.changesByAction ?? []} empty="No knowledge changes." />
          </div>
        </CardContent>
      </Card>

      {data && (
        <p className="text-xs text-muted-foreground">
          Generated {formatDateTime(data.generatedAt)} · window {data.range.from ? formatDateTime(data.range.from) : "all time"} → {formatDateTime(data.range.to)}
        </p>
      )}
    </div>
  );
}
