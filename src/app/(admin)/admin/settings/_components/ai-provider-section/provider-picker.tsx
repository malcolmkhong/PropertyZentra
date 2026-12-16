"use client";

/** [INPUT]: depends on static provider presets, custom provider views and ProviderLogo
 * [OUTPUT]: exports ProviderPicker with static presets and dynamic custom providers
 * [POS]: provider settings selector; links to /admin/ai/providers for custom provider management
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** AI provider section — provider selector (step 1). */
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AI_PROVIDER_PRESETS } from "@/lib/ai/providers";
import Link from "next/link";
import { ProviderLogo } from "@/components/ai/provider-logo";
import type { CustomProviderState, ProviderState } from "./ai-provider-types";

export function ProviderPicker({
  value,
  providers,
  customProviders = [],
  onChange,
}: {
  value: string;
  providers: Record<string, ProviderState>;
  customProviders?: CustomProviderState[];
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
          {customProviders.map((custom) => {
            const st = providers[custom.providerId];
            return (
              <SelectItem key={custom.providerId} value={custom.providerId} disabled={!custom.isEnabled}>
                <span className="flex items-center gap-2">
                  <ProviderLogo id={custom.providerId} size="sm" />
                  <span className="font-medium">{custom.displayName}</span>
                  <span className="text-muted-foreground">— Custom {custom.apiType === "anthropic_compatible" ? "Anthropic" : "OpenAI"} protocol</span>
                  {!custom.isEnabled && <span className="text-muted-foreground">(disabled)</span>}
                  {st?.connection.status === "connected" && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-emerald-500" aria-label="connected" />}
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      <p className="text-[11px] text-muted-foreground">
        Switching providers shows that provider&apos;s own key, base URL and model list — nothing is shared between providers.{" "}
        <Link href="/admin/ai/providers" className="underline underline-offset-2">Manage custom providers</Link>
      </p>
    </div>
  );
}
