"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw, ScrollText } from "lucide-react";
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

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export function LogsViewer({ initialItems, initialTotal }: { initialItems: LogRow[]; initialTotal: number }) {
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

  const load = useCallback(async (resetPage = true) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: "1", pageSize: String(FETCH_PAGE_SIZE) });
      if (level !== "ALL") qs.set("level", level);
      if (source.trim()) qs.set("source", source.trim());
      const data = await apiJson<{ items: LogRow[]; total: number }>(`/api/admin/logs?${qs.toString()}`);
      setItems(data.items);
      setTotal(data.total);
      if (resetPage) setViewPage(1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load logs");
    } finally {
      setLoading(false);
    }
  }, [level, source]);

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
      {/* Toolbar */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Select value={level} onValueChange={setLevel}>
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
          placeholder="Filter by source (e.g. scheduler, agent:news_research)"
          className="h-9 w-full md:w-72"
          aria-label="Filter by source"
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
