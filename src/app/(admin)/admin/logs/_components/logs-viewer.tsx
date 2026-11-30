"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw, ScrollText, ShieldAlert, ShieldBan, ShieldOff, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type LogRow = {
  id: string;
  level: string;
  source: string;
  action: string | null;
  message: string;
  meta: string | null;
  createdAt: string;
};

const LEVELS = ["INFO", "WARN", "ERROR", "AUDIT"];
const LEVEL_BADGE: Record<string, string> = {
  INFO: "border-transparent bg-muted text-muted-foreground",
  WARN: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  ERROR: "border-transparent bg-destructive text-white",
  AUDIT: "border-transparent bg-charcoal text-white",
};
const FETCH_PAGE_SIZE = 200; // server cap
const VIEW_PAGE_SIZE = 25; // client pagination

type SecurityStats = {
  failed24h: number;
  blocked24h: number;
  suspendedAccounts: number;
  lastEventAt: string | null;
  lastEventMessage: string | null;
};

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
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
  const [mode, setMode] = useState<"ALL" | "SECURITY">("ALL");
  const [items, setItems] = useState<LogRow[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [level, setLevel] = useState("ALL");
  const [sourceInput, setSourceInput] = useState("");
  const [source, setSource] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [loading, setLoading] = useState(false);
  const [viewPage, setViewPage] = useState(1);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mounted = useRef(false);

  const load = useCallback(
    async (resetPage = true) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({ page: "1", pageSize: String(FETCH_PAGE_SIZE) });
        if (level !== "ALL") qs.set("level", level);
        if (source.trim()) qs.set("source", source.trim());
        if (mode === "SECURITY") {
          qs.set("source", "auth");
          qs.set("actionPrefix", "signin.");
        }
        const data = await apiJson<{ items: LogRow[]; total: number }>(`/api/admin/logs?${qs.toString()}`);
        setItems(data.items);
        setTotal(data.total);
        if (resetPage) setViewPage(1);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to load logs");
      } finally {
        setLoading(false);
      }
    },
    [level, source, mode],
  );

  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    load();
  }, [load]);

  // source filter debounced
  useEffect(() => {
    const t = setTimeout(() => setSource(sourceInput), 350);
    return () => clearTimeout(t);
  }, [sourceInput]);

  // auto-refresh every 15s (keeps the current page)
  useEffect(() => {
    if (autoRefresh) {
      tickRef.current = setInterval(() => { load(false); }, 15000);
    }
    return () => {
      if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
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
              setLevel("ALL");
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
          {[
            {
              label: "Failed sign-ins (24h)",
              value: String(security.failed24h),
              icon: ShieldAlert,
              hint: "Unknown accounts & wrong passwords",
            },
            {
              label: "Blocked attempts (24h)",
              value: String(security.blocked24h),
              icon: ShieldBan,
              hint: "Suspended accounts trying to sign in",
            },
          ].map((card) => (
            <div key={card.label} className="rounded-lg border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{card.label}</p>
                <card.icon className="h-4 w-4 text-bronze" aria-hidden="true" />
              </div>
              <p className="mt-2 font-serif text-2xl font-semibold">{card.value}</p>
              <p className="mt-1 text-[11px] leading-tight text-muted-foreground">{card.hint}</p>
            </div>
          ))}
          <div className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Non-active accounts</p>
              <ShieldOff className="h-4 w-4 text-bronze" aria-hidden="true" />
            </div>
            <p className="mt-2 font-serif text-2xl font-semibold">{security.suspendedAccounts}</p>
            <p className="mt-1 text-[11px] leading-tight text-muted-foreground">Currently SUSPENDED / non-ACTIVE</p>
          </div>
          <div className="rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Last auth event</p>
              <Clock className="h-4 w-4 text-bronze" aria-hidden="true" />
            </div>
            <p className="mt-2 text-sm font-medium leading-snug">
              {security.lastEventAt ? formatDateTime(security.lastEventAt) : "—"}
            </p>
            <p className="mt-1 line-clamp-2 text-[11px] leading-tight text-muted-foreground">
              {security.lastEventMessage ?? "No sign-in events recorded yet."}
            </p>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Select value={level} onValueChange={setLevel} disabled={mode === "SECURITY"}>
          <SelectTrigger className="h-9 w-full md:w-40" aria-label="Filter by level">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All levels</SelectItem>
            {LEVELS.map((l) => (
              <SelectItem key={l} value={l}>{l}</SelectItem>
            ))}
          </SelectContent>
        </Select>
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
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{row.action ?? "—"}</TableCell>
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
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Page {viewPage} of {viewTotalPages}</p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={viewPage <= 1} onClick={() => setViewPage((p) => Math.max(1, p - 1))}>Prev</Button>
          <Button variant="outline" size="sm" disabled={viewPage >= viewTotalPages} onClick={() => setViewPage((p) => Math.min(viewTotalPages, p + 1))}>Next</Button>
        </div>
      </div>
    </div>
  );
}
