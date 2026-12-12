"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw, ScrollText, ShieldAlert, ShieldBan, ShieldOff, Clock, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FilterSelect, valueOptions } from "@/components/admin/filter-select";
import { PagePager } from "@/components/admin/table-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER, formatDateTime } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";

type LogRow = {
  id: string;
  level: string;
  source: string;
  action: string | null;
  message: string;
  meta: string | null;
  createdAt: string;
};

type ViewMode = "ALL" | "SECURITY";

const LEVELS = ["INFO", "WARN", "ERROR", "AUDIT"];
const LEVEL_BADGE: Record<string, string> = {
  INFO: "border-transparent bg-muted text-muted-foreground",
  WARN: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  ERROR: "border-transparent bg-destructive text-white",
  AUDIT: "border-transparent bg-charcoal text-white",
};
const FETCH_PAGE_SIZE = 200; // server cap
const VIEW_PAGE_SIZE = 25; // client pagination
const AUTO_REFRESH_MS = 15000;

type SecurityStats = {
  failed24h: number;
  blocked24h: number;
  nonActiveAccounts: number;
  lastEventAt: string | null;
  lastEventMessage: string | null;
};

/** One card of the security overview strip. */
function SecurityCard({
  label,
  icon: Icon,
  value,
  hint,
  valueClassName = "font-serif text-2xl font-semibold",
  hintClassName,
}: {
  label: string;
  icon: LucideIcon;
  value: string;
  hint: string;
  valueClassName?: string;
  hintClassName?: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 text-bronze" aria-hidden="true" />
      </div>
      <p className={cn("mt-2", valueClassName)}>{value}</p>
      <p className={cn("mt-1 text-[11px] leading-tight text-muted-foreground", hintClassName)}>{hint}</p>
    </div>
  );
}

export function LogsViewer({
  initialItems,
  initialTotal,
  security,
}: {
  initialItems: LogRow[];
  initialTotal: number;
  security: SecurityStats;
}) {
  const [mode, setMode] = useState<ViewMode>("ALL");
  const [items, setItems] = useState<LogRow[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [level, setLevel] = useState(ALL_FILTER);
  const [sourceInput, setSourceInput] = useState("");
  const source = useDebouncedValue(sourceInput);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [loading, setLoading] = useState(false);
  const [viewPage, setViewPage] = useState(1);
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // the server already rendered the first page â€” skip the initial fetch
  const hasMounted = useRef(false);

  const load = useCallback(
    async (resetPage = true) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: "1", pageSize: String(FETCH_PAGE_SIZE) });
        if (level !== ALL_FILTER) params.set("level", level);
        if (source.trim()) params.set("source", source.trim());
        if (mode === "SECURITY") {
          params.set("source", "auth");
          params.set("actionPrefix", "signin.");
        }
        const data = await apiJson<{ items: LogRow[]; total: number }>(`/api/admin/logs?${params.toString()}`);
        setItems(data.items);
        setTotal(data.total);
        if (resetPage) setViewPage(1);
      } catch (e) {
        toast.error(errorMessage(e, "Failed to load logs"));
      } finally {
        setLoading(false);
      }
    },
    [level, source, mode],
  );

  useEffect(() => {
    if (!hasMounted.current) { hasMounted.current = true; return; }
    load();
  }, [load]);

  // auto-refresh every 15s (keeps the current page)
  useEffect(() => {
    if (autoRefresh) {
      refreshTimerRef.current = setInterval(() => { load(false); }, AUTO_REFRESH_MS);
    }
    return () => {
      if (refreshTimerRef.current) { clearInterval(refreshTimerRef.current); refreshTimerRef.current = null; }
    };
  }, [autoRefresh, load]);

  const viewTotalPages = Math.max(1, Math.ceil(items.length / VIEW_PAGE_SIZE));
  const viewRows = items.slice((viewPage - 1) * VIEW_PAGE_SIZE, viewPage * VIEW_PAGE_SIZE);

  return (
    <div className="flex flex-col gap-4">
      {/* view mode: all logs vs security events */}
      <div className="flex w-fit rounded-lg border bg-muted/50 p-1" role="tablist" aria-label="Log view mode">
        {([
          ["ALL", "All logs"],
          ["SECURITY", "Security"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => {
              setMode(value);
              setLevel(ALL_FILTER);
              setSourceInput("");
            }}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
              mode === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {value === "SECURITY" && <ShieldAlert className="h-3.5 w-3.5 text-bronze" aria-hidden="true" />}
            {label}
          </button>
        ))}
      </div>

      {/* security overview cards */}
      {mode === "SECURITY" && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SecurityCard
            label="Failed sign-ins (24h)"
            icon={ShieldAlert}
            value={String(security.failed24h)}
            hint="Unknown accounts & wrong passwords"
          />
          <SecurityCard
            label="Blocked attempts (24h)"
            icon={ShieldBan}
            value={String(security.blocked24h)}
            hint="Suspended accounts trying to sign in"
          />
          <SecurityCard
            label="Non-active accounts"
            icon={ShieldOff}
            value={String(security.nonActiveAccounts)}
            hint="Currently SUSPENDED / non-ACTIVE"
          />
          <SecurityCard
            label="Last auth event"
            icon={Clock}
            value={security.lastEventAt ? formatDateTime(security.lastEventAt) : "â€”"}
            valueClassName="text-sm font-medium leading-snug"
            hint={security.lastEventMessage ?? "No sign-in events recorded yet."}
            hintClassName="line-clamp-2"
          />
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <FilterSelect
          value={level}
          onValueChange={setLevel}
          allLabel="All levels"
          options={valueOptions(LEVELS)}
          ariaLabel="Filter by level"
          triggerClassName="h-9 w-full md:w-40"
          disabled={mode === "SECURITY"}
        />
        <Input
          value={sourceInput}
          onChange={(e) => setSourceInput(e.target.value)}
          placeholder={mode === "SECURITY" ? "Source is fixed to auth events" : "Filter by source (e.g. scheduler, agent:news_research)"}
          className="h-9 w-full md:w-72"
          aria-label="Filter by source"
          disabled={mode === "SECURITY"}
        />
        <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5">
          <Switch id="logs-auto" checked={autoRefresh} onCheckedChange={setAutoRefresh} aria-label="Toggle auto refresh" />
          <Label htmlFor="logs-auto" className="cursor-pointer text-xs text-muted-foreground">Auto-refresh 15s</Label>
        </div>
        <Button variant="outline" className="h-9 md:ml-auto" onClick={() => load(false)} disabled={loading}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Showing {viewRows.length} of {items.length} matched log entries (server returns up to {FETCH_PAGE_SIZE} per query; total {total} in the system)
        {loading && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin" />}
      </p>

      {/* Table */}
      {items.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No log entries match"
          description="Adjust the level or source filters to widen the search."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[90px]">Level</TableHead>
                <TableHead className="w-[170px]">Source</TableHead>
                <TableHead className="w-[120px]">Action</TableHead>
                <TableHead>Message</TableHead>
                <TableHead className="w-[170px]">Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {viewRows.map((row) => (
                <TableRow key={row.id} className="align-top">
                  <TableCell>
                    <Badge variant="outline" className={LEVEL_BADGE[row.level]}>{row.level}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{row.source}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.action ?? "â€”"}</TableCell>
                  <TableCell className="whitespace-normal text-sm">{row.message}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground" title={row.createdAt}>
                    {formatDateTime(row.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Client pagination */}
      <PagePager page={viewPage} totalPages={viewTotalPages} onPageChange={setViewPage} />
    </div>
  );
}
