"use client";

/** AI provider section — base URL field (step 3) and the wire-protocol picker for the custom preset. */
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AiProviderPreset } from "@/lib/ai/providers";

export function EndpointFields({
  preset,
  supportsCustomBaseUrl,
  baseUrl,
  onBaseUrlChange,
  customFlavor,
  onCustomFlavorChange,
}: {
  preset: AiProviderPreset;
  supportsCustomBaseUrl: boolean;
  baseUrl: string;
  onBaseUrlChange: (value: string) => void;
  customFlavor: string;
  onCustomFlavorChange: (value: string) => void;
}) {
  return (
    <>
      {/* 3 — Base URL (only when the provider requires or supports one) */}
      {supportsCustomBaseUrl && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiBaseUrl">
            Base URL {preset.requiresBaseUrl && <span className="text-destructive">*</span>}
          </Label>
          <Input
            id="set-aiBaseUrl"
            value={baseUrl}
            onChange={(e) => onBaseUrlChange(e.target.value)}
            placeholder={preset.defaultBaseUrl ?? "https://your-endpoint.example.com/v1"}
            className="font-mono text-xs"
          />
          <p className="text-[11px] text-muted-foreground">
            {preset.requiresBaseUrl
              ? "Required for this provider — point it at your own endpoint."
              : preset.id === "custom"
                ? "Your server's root API URL."
                : `Leave empty to use the official endpoint (${preset.defaultBaseUrl}).`}
          </p>
        </div>
      )}

      {/* wire protocol for the custom preset */}
      {preset.id === "custom" && (
        <div className="grid gap-1.5">
          <Label htmlFor="set-aiCustomFlavor">API protocol</Label>
          <Select value={customFlavor === "anthropic" ? "anthropic" : "openai"} onValueChange={onCustomFlavorChange}>
            <SelectTrigger id="set-aiCustomFlavor" className="w-full md:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="openai">OpenAI chat-completions protocol</SelectItem>
              <SelectItem value="anthropic">Anthropic messages protocol</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
    </>
  );
}
