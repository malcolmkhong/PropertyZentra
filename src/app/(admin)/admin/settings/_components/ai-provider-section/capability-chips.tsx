"use client";

/** AI provider section — compact capability chips line for the selected provider preset. */
import { BadgeCheck, Coins, Gauge, ListChecks, Network } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AiProviderPreset } from "@/lib/ai/providers";
import { cn } from "@/lib/core/utils";

export function CapabilityChip({ icon, label, value, ok, note }: { icon: React.ReactNode; label: string; value: string; ok: boolean | null; note?: string }) {
  const chip = (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium",
        ok === true && "border-emerald-200 bg-emerald-50 text-emerald-800",
        ok === false && "border-muted bg-muted/40 text-muted-foreground",
        ok === null && "border-border bg-card text-foreground",
      )}
    >
      {icon}
      <span className="text-muted-foreground">{label}:</span> {value}
    </span>
  );
  return note ? (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent className="max-w-72 text-xs">{note}</TooltipContent>
    </Tooltip>
  ) : (
    chip
  );
}

export function CapabilityLine({ preset }: { preset: AiProviderPreset }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <CapabilityChip icon={<BadgeCheck className="h-3 w-3" />} label="Text" value="supported" ok />
      <CapabilityChip
        icon={<Network className="h-3 w-3" />}
        label="Network"
        value={preset.capabilities.network ? "supported" : "not supported"}
        ok={preset.capabilities.network}
        note={preset.capabilities.networkNote}
      />
      <CapabilityChip icon={<ListChecks className="h-3 w-3" />} label="Model list" value={preset.discovery === "api" ? "live from provider API" : preset.discovery === "static" ? "platform fixed" : "manual entry"} ok={preset.discovery === "none" ? false : null} />
      <CapabilityChip
        icon={<Coins className="h-3 w-3" />}
        label="Cost tracking"
        value={preset.capabilities.cost === "synced" ? "live pricing" : preset.capabilities.cost === "static" ? "reference pricing" : "unknown"}
        ok={preset.capabilities.cost === "unknown" ? false : null}
        note={preset.capabilities.cost === "unknown" ? "No pricing data for this provider — usage is recorded without a cost estimate." : undefined}
      />
      <CapabilityChip icon={<Gauge className="h-3 w-3" />} label="Usage" value="every call logged" ok />
    </div>
  );
}
