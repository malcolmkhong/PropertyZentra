"use client";

/**
 * AI provider section — credit prices of the chat models (sen per 1,000 tokens). Lists the provider's
 * selected model and every model an assistant allows, each with the price the assistants actually
 * charge (an assistant's own price, else this price, else the default for the model's Auto role) —
 * Q8. Members and agents pay tokens ÷ 1,000 × price per reply (at least 1 sen); exempt roles pay
 * nothing. Saved through PUT /api/admin/settings (aiModelCreditPrices, creditsDefaultSenPer1kTokens).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Coins, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorBanner } from "@/components/admin/form-field";
import {
  DEFAULT_CREDIT_PRICE_KEY,
  FAST_MODEL_SEN_PER_1K,
  MODEL_CREDIT_PRICES_KEY,
  STRONG_MODEL_SEN_PER_1K,
  parseModelCreditPrices,
} from "@/lib/ai/providers";
import type { AdminAssistantsResponse } from "@/lib/ai/assistants/types";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import type { ProviderState } from "./ai-provider-types";
import { chargedLine, priceInputError, priceRows } from "./credit-price-rows";

const USD_RATE_KEY = "creditsUsdToMyrRate";
const ASSISTANTS_HREF = "/admin/assistants";

type SettingsPayload = { items: { key: string; value: string }[] };

export function CreditPrices({ providers, activeProviderId }: { providers: Record<string, ProviderState>; activeProviderId: string }) {
  const [loaded, setLoaded] = useState(false);
  const [stored, setStored] = useState<{ prices: Record<string, number>; fast: string; usdToMyr: number }>({ prices: {}, fast: String(FAST_MODEL_SEN_PER_1K), usdToMyr: 0 });
  const [assistants, setAssistants] = useState<AdminAssistantsResponse>({ assistants: [], models: [], exemptRoles: [] });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [fastDraft, setFastDraft] = useState(String(FAST_MODEL_SEN_PER_1K));
  const [saving, setSaving] = useState(false);
  /** a save was tried: the summary under the list says what to fix */
  const [triedSave, setTriedSave] = useState(false);

  const load = useCallback(async () => {
    try {
      const [data, assistantData] = await Promise.all([
        apiJson<SettingsPayload>("/api/admin/settings"),
        apiJson<AdminAssistantsResponse>("/api/admin/assistants").catch(() => ({ assistants: [], models: [], exemptRoles: [] })),
      ]);
      const value = (key: string) => data.items.find((item) => item.key === key)?.value;
      const prices = parseModelCreditPrices(value(MODEL_CREDIT_PRICES_KEY));
      const fast = value(DEFAULT_CREDIT_PRICE_KEY) ?? String(FAST_MODEL_SEN_PER_1K);
      setStored({ prices, fast, usdToMyr: Number(value(USD_RATE_KEY)) || 0 });
      setAssistants(assistantData);
      setDrafts(Object.fromEntries(Object.entries(prices).map(([ref, sen]) => [ref, String(sen)])));
      setFastDraft(fast);
      setTriedSave(false);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the credit prices"));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const fastError = fastDraft.trim() === "" ? "Enter a price — it is used for every model without one" : priceInputError(fastDraft);
  const typedPrices = useMemo(
    () => Object.fromEntries(Object.entries(drafts).filter(([, text]) => text.trim() !== "" && !priceInputError(text)).map(([ref, text]) => [ref, Number(text)])),
    [drafts],
  );
  const rows = useMemo(
    () => priceRows({
      providers,
      activeProviderId,
      assistants: assistants.assistants,
      choices: assistants.models,
      typedPrices,
      fastSenPer1k: fastError ? null : Number(fastDraft),
      usdToMyr: stored.usdToMyr,
      exemptRoles: assistants.exemptRoles ?? [],
    }),
    [providers, activeProviderId, assistants, typedPrices, fastError, fastDraft, stored.usdToMyr],
  );
  const errors = Object.fromEntries(rows.map((row) => [row.ref, priceInputError(drafts[row.ref] ?? "")]));
  const invalidCount = Number(Boolean(fastError)) + Object.values(errors).filter(Boolean).length;
  const dirty = fastDraft !== stored.fast || rows.some((row) => (drafts[row.ref] ?? "") !== (stored.prices[row.ref] === undefined ? "" : String(stored.prices[row.ref])));

  async function save() {
    setTriedSave(true);
    if (invalidCount > 0) {
      // say what is wrong instead of a dead button; the first bad field takes focus
      document.querySelector<HTMLInputElement>("[data-credit-price][aria-invalid='true']")?.focus();
      return;
    }
    // prices of models not listed here (a model no longer used) are kept
    const prices = { ...stored.prices };
    for (const row of rows) {
      const text = (drafts[row.ref] ?? "").trim();
      if (text === "") delete prices[row.ref];
      else prices[row.ref] = Number(text);
    }
    setSaving(true);
    try {
      await apiJson("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ settings: [{ key: MODEL_CREDIT_PRICES_KEY, value: JSON.stringify(prices) }, { key: DEFAULT_CREDIT_PRICE_KEY, value: fastDraft.trim() }] }),
      });
      toast.success("Credit prices saved — change recorded in the audit log");
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the credit prices"));
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return null;

  return (
    <div className="grid gap-2 rounded-lg border px-3 py-3">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold"><Coins className="h-3.5 w-3.5 text-muted-foreground" /> Credit prices for the AI assistant</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          Sen per 1,000 tokens. A reply costs tokens ÷ 1,000 × price, at least 1 sen; 0 makes a model free. Leave a price empty to use the default
          for the model&apos;s Auto role. An assistant&apos;s own price (
          <Link href={ASSISTANTS_HREF} className="font-medium text-bronze-dark underline-offset-2 hover:underline">Assistants page</Link>
          ) wins over this one. Exempt roles (Settings → Credits) never pay.
        </p>
      </div>
      {rows.length === 0 && <p className="text-[11px] text-muted-foreground">Choose a model above to set its price.</p>}
      {rows.map((row) => {
        const typed = drafts[row.ref] ?? "";
        return (
          <div key={row.ref} className="grid gap-1 sm:grid-cols-[minmax(0,1fr)_7rem] sm:items-start">
            <div className="min-w-0">
              <Label htmlFor={`price-${row.ref}`} className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="min-w-0 truncate">{row.vendor} · <span className="font-mono">{row.model}</span></span>
                {row.inUse && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">provider model</span>}
                {row.charged.length > 0 && (
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    {row.charged.map((charge) => `${charge.assistant} (${charge.tier === "strong" ? "Strong" : "Fast"})`).join(", ")}
                  </span>
                )}
              </Label>
              <p className="text-[11px] text-muted-foreground">
                {chargedLine(row)}
                {row.usd ? ` · provider cost $${row.usd.prompt} / $${row.usd.completion} per 1M tokens` : " · provider cost unknown"}
              </p>
              {row.tierSource === "unknown" && (
                <p className="text-[11px] text-amber-700">
                  Model not recognised, so it counts as a fast model. If it is a strong one, set its Auto role on the{" "}
                  <Link href={ASSISTANTS_HREF} className="font-medium underline-offset-2 hover:underline">Assistants page</Link>.
                </p>
              )}
              {errors[row.ref] && <p className="text-[11px] text-destructive" id={`price-${row.ref}-error`}>{errors[row.ref]}</p>}
            </div>
            <Input
              id={`price-${row.ref}`}
              data-credit-price
              inputMode="numeric"
              className="h-8 text-xs"
              value={typed}
              placeholder={`${row.platform.senPer1k} (default)`}
              aria-invalid={Boolean(errors[row.ref])}
              aria-describedby={errors[row.ref] ? `price-${row.ref}-error` : undefined}
              onChange={(event) => setDrafts((current) => ({ ...current, [row.ref]: event.target.value }))}
            />
          </div>
        );
      })}
      <div className="grid gap-1 border-t pt-2 sm:grid-cols-[minmax(0,1fr)_7rem] sm:items-start">
        <div>
          <Label htmlFor="price-fast-default" className="text-xs">Default for fast models</Label>
          <p className="text-[11px] text-muted-foreground">Used when a fast model has no price of its own. Strong models default to {STRONG_MODEL_SEN_PER_1K} sen.</p>
          {fastError && <p className="text-[11px] text-destructive" id="price-fast-default-error">{fastError}</p>}
        </div>
        <Input
          id="price-fast-default"
          data-credit-price
          inputMode="numeric"
          className="h-8 text-xs"
          value={fastDraft}
          aria-invalid={Boolean(fastError)}
          aria-describedby={fastError ? "price-fast-default-error" : undefined}
          onChange={(event) => setFastDraft(event.target.value)}
        />
      </div>
      {triedSave && invalidCount > 0 && (
        <FormErrorBanner message={`Not saved — fix ${invalidCount === 1 ? "the price" : `${invalidCount} prices`} marked in red.`} />
      )}
      <div className="flex justify-end">
        <Button type="button" size="sm" onClick={() => void save()} disabled={saving || !dirty}>
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save prices
        </Button>
      </div>
    </div>
  );
}
