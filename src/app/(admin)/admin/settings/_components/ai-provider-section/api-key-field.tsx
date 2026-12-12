"use client";

/** AI provider section — API key field (step 2): masked saved key with Replace / Remove, or the key input. */
import { EyeOff, KeyRound, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { AiProviderPreset } from "@/lib/ai/providers";
import type { ProviderState } from "./ai-provider-types";

export function ApiKeyField({
  preset,
  entry,
  keyMode,
  keyDraft,
  removingKey,
  onReplace,
  onCancelReplace,
  onKeyDraftChange,
  onRemoveKey,
}: {
  preset: AiProviderPreset;
  entry: ProviderState;
  keyMode: "hidden" | "replace";
  keyDraft: string;
  removingKey: boolean;
  onReplace: () => void;
  onCancelReplace: () => void;
  onKeyDraftChange: (value: string) => void;
  onRemoveKey: () => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="set-aiApiKey">
        API key {preset.requiresApiKey ? <span className="text-destructive">*</span> : <span className="font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {entry.hasApiKey && keyMode === "hidden" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1.5 font-mono text-xs" aria-label="Saved API key (masked)">
            <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
            {entry.apiKeyMasked || "••••"}
            <span className="text-[10px] text-muted-foreground">saved — stored server-side only</span>
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onReplace}>
            Replace
          </Button>
          <ConfirmDialog
            trigger={
              <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/5 hover:text-destructive" disabled={removingKey}>
                {removingKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />} Remove
              </Button>
            }
            title={<>Remove the {preset.vendor} API key?</>}
            titleClassName="font-serif"
            description="The stored key is deleted from the platform database. The model list and selected model are kept, but the connection shows as not connected until you add and verify a new key."
            confirmLabel="Remove key"
            onConfirm={onRemoveKey}
          />
        </div>
      ) : (
        <div className="flex gap-2">
          <Input
            id="set-aiApiKey"
            type="password"
            value={keyDraft}
            onChange={(e) => onKeyDraftChange(e.target.value)}
            placeholder={preset.keyHint ?? (entry.hasApiKey ? "Paste a new key to replace the saved one" : "Paste your API key")}
            className="font-mono text-xs"
            autoComplete="off"
          />
          {keyMode === "replace" && (
            <Button type="button" variant="ghost" size="icon" onClick={onCancelReplace} aria-label="Cancel key replacement">
              <EyeOff className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
        {preset.keySignupUrl && (
          <>
            <a href={preset.keySignupUrl} target="_blank" rel="noreferrer" className="underline">Get a {preset.vendor} key</a>
            {" · "}
          </>
        )}
        The key is saved to the server database automatically and never displayed again — only a masked preview like {entry.apiKeyMasked || "abcd…wxyz"}.
      </p>
    </div>
  );
}
