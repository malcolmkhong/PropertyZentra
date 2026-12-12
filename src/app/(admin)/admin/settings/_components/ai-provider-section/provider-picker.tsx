"use client";

/** AI provider section — provider selector (step 1). */
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AI_PROVIDER_PRESETS } from "@/lib/ai/providers";
import { ProviderLogo } from "@/components/ai/provider-logo";
import type { ProviderState } from "./ai-provider-types";

export function ProviderPicker({
  value,
  providers,
  onChange,
}: {
  value: string;
  providers: Record<string, ProviderState>;
  onChange: (id: string) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="set-aiProvider">Provider</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="set-aiProvider" className="w-full md:w-96">
          <SelectValue placeholder="Choose an AI provider…" />
        </SelectTrigger>
        <SelectContent>
          {AI_PROVIDER_PRESETS.map((provider) => {
            const st = providers[provider.id];
            return (
              <SelectItem key={provider.id} value={provider.id}>
                <span className="flex items-center gap-2">
                  <ProviderLogo id={provider.id} size="sm" />
                  <span className="font-medium">{provider.vendor}</span>
                  <span className="text-muted-foreground">— {provider.label}</span>
                  {st?.connection.status === "connected" && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-emerald-500" aria-label="connected" />}
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      <p className="text-[11px] text-muted-foreground">
        Switching providers shows that provider&apos;s own key, base URL and model list — nothing is shared between providers.
      </p>
    </div>
  );
}
