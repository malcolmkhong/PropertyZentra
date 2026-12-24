"use client";

/** AI provider section — collapsible usage ledger (totals + recent completions). */
import { ChevronRight, Gauge, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatAiCost } from "@/lib/ai/providers";
import { formatDateTime, formatSen } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import type { UsagePayload } from "./ai-provider-types";

export function UsageLedger({
  usage,
  open,
  onOpenChange,
  onRefresh,
}: {
  usage: UsagePayload | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => void;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <div className="overflow-hidden rounded-lg border">
        <CollapsibleTrigger asChild>
          <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold hover:bg-muted/40" aria-expanded={open}>
            <Gauge className="h-3.5 w-3.5 text-muted-foreground" />
            Usage ledger
            <span className="font-normal text-muted-foreground">— every completion, tokens, cost, credits</span>
            <ChevronRight className={cn("ml-auto h-3.5 w-3.5 text-muted-foreground transition-transform", open && "rotate-90")} />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t px-3 py-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-5">
                {[
                  { label: "Requests", value: `${usage?.totals.requests ?? 0}`, sub: `${usage?.totals.errors ?? 0} error(s)${usage?.totals.cancelled ? ` · ${usage.totals.cancelled} stopped` : ""}` },
                  { label: "Tokens in", value: (usage?.totals.promptTokens ?? 0).toLocaleString(), sub: "prompt" },
                  { label: "Tokens out", value: (usage?.totals.completionTokens ?? 0).toLocaleString(), sub: "completion" },
                  { label: "Cost", value: formatAiCost(usage && usage.totals.pricedRequests > 0 ? usage.totals.costUsd : null), sub: `${usage?.totals.pricedRequests ?? 0}/${usage?.totals.requests ?? 0} priced` },
                  { label: "Credits", value: formatSen(usage?.totals.creditsSen ?? 0), sub: "charged to users" },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-lg border bg-card p-2">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{stat.label}</p>
                    <p className="mt-0.5 truncate text-sm font-semibold tabular-nums">{stat.value}</p>
                    <p className="text-[10px] text-muted-foreground">{stat.sub}</p>
                  </div>
                ))}
              </div>
              <Button type="button" variant="ghost" size="sm" className="ml-2 h-7 px-2 text-[11px]" onClick={onRefresh}>
                <RefreshCw className="h-3 w-3" /> Refresh
              </Button>
            </div>
            <div className="max-h-56 overflow-y-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted/60 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">When</th>
                    <th className="px-2.5 py-1.5 font-medium">Provider / model</th>
                    <th className="px-2.5 py-1.5 font-medium">Operation</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">Tokens</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">Cost</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">Credits</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(usage?.recent.length ?? 0) === 0 && (
                    <tr><td colSpan={7} className="px-2.5 py-3 text-center text-muted-foreground">No AI calls recorded yet — run a test or an agent.</td></tr>
                  )}
                  {(usage?.recent ?? []).map((call) => (
                    <tr key={call.id} className="border-t align-top">
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-muted-foreground">{formatDateTime(call.createdAt)}</td>
                      <td className="px-2.5 py-1.5 font-mono text-[11px]">
                        {call.providerLabel}
                        <span className="block text-muted-foreground">{call.model}</span>
                        <span className="block text-[10px] text-muted-foreground" title={call.upstreamRequestId ? `upstream request ${call.upstreamRequestId}` : undefined}>
                          {call.egressMode === "gateway" ? `gateway${call.gatewayId ? `:${call.gatewayId}` : ""}` : call.routeCategory ?? "direct"}
                        </span>
                      </td>
                      <td className="px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">{call.operation}</td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">
                        {(call.totalTokens ?? 0).toLocaleString()}{call.tokensEstimated ? "~" : ""}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{call.pricingKnown ? formatAiCost(call.costUsd) : "—"}</td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{typeof call.creditsSen === "number" ? `${call.creditsSen} sen` : "—"}</td>
                      <td className="px-2.5 py-1.5 text-right">
                        <Badge variant={call.status === "SUCCESS" ? "secondary" : call.status === "CANCELLED" ? "outline" : "destructive"} className="text-[10px]">{call.status === "CANCELLED" ? "Stopped" : call.status}</Badge>
                        {call.errorCategory && call.status !== "CANCELLED" && <span className="block text-[10px] text-muted-foreground">{call.errorCategory}</span>}
                        {call.errorMessage && call.status !== "CANCELLED" && <span className="block max-w-40 truncate text-[10px] text-destructive" title={call.errorMessage}>{call.errorMessage}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
