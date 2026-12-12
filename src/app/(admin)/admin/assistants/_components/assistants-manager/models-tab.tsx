"use client";

/**
 * Editor tab "Models & prices": which provider models the assistant may use, the label users see,
 * the per-assistant credit price (blank = platform price), the Auto role and the default (Auto when
 * more than one model is allowed — owner decision 5).
 */
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/admin/form-field";
import {
  ASSISTANT_LIMITS, AUTO_MODEL,
  type AdminModelChoice, type AssistantFieldError, type ModelRef, type ModelTier,
} from "@/lib/ai/assistants/types";
import { STRONG_MODEL_SEN_PER_1K } from "@/lib/ai/providers/credit-pricing";
import { cn } from "@/lib/core/utils";
import {
  AI_PROVIDER_SETTINGS_HREF, TIER_LABEL,
  effectivePrice, estimateLabel, fieldError, fixDefaultModel, modelName, newModelDraft, platformPrice,
  type AssistantDraft, type ModelDraft,
} from "./assistants-types";
import { FieldMessage } from "./field-message";

/** Select value for "derive the tier from the model". */
const DETECTED_TIER = "detected";

type Row = { ref: ModelRef; choice: AdminModelChoice | undefined; index: number };

export function ModelsTab({
  draft,
  update,
  errors,
  choices,
  unavailable,
  typicalTokens,
  exemptNote,
}: {
  draft: AssistantDraft;
  update: (patch: Partial<AssistantDraft>) => void;
  errors: AssistantFieldError[];
  /** models of every configured provider (GET /api/admin/assistants) */
  choices: AdminModelChoice[];
  /** allowed models no longer offered by a connected provider */
  unavailable: ModelRef[];
  typicalTokens: number;
  /** set when every user of this assistant is exempt from credits ("Free for agents (exempt in Credits & payments)") */
  exemptNote?: string;
}) {
  const allowedRefs = draft.models.map((model) => model.ref);
  // allowed models first (in their order), then the rest of the catalogue
  const rows: Row[] = [
    ...draft.models.map((model, index) => ({ ref: model.ref, choice: choices.find((choice) => choice.ref === model.ref), index })),
    ...choices.filter((choice) => !allowedRefs.includes(choice.ref)).map((choice) => ({ ref: choice.ref, choice, index: -1 })),
  ];

  function setModels(models: ModelDraft[]) {
    update({ models, defaultModel: fixDefaultModel(models, draft.defaultModel) });
  }

  function toggle(row: Row, allowed: boolean) {
    if (allowed && row.choice) setModels([...draft.models, newModelDraft(row.choice)]);
    if (!allowed) setModels(draft.models.filter((model) => model.ref !== row.ref));
  }

  function patchModel(index: number, patch: Partial<ModelDraft>) {
    update({ models: draft.models.map((model, i) => (i === index ? { ...model, ...patch } : model)) });
  }

  return (
    <div className="grid gap-4">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Models come from every provider with a saved, working key in{" "}
        <Link href={AI_PROVIDER_SETTINGS_HREF} className="inline-flex items-center gap-0.5 font-medium text-bronze-dark underline-offset-2 hover:underline">
          Settings → AI provider <ExternalLink className="h-3 w-3" aria-hidden />
        </Link>
        . Prices are sen per 1,000 tokens; an empty price uses the platform price set there — for a model without one,
        its Auto role sets the default (Fast: the platform default, Strong: {STRONG_MODEL_SEN_PER_1K} sen). Estimates assume about{" "}
        {typicalTokens.toLocaleString("en-MY")} tokens per question.
        {!draft.chargeCredits && " Credits are off for this assistant (Behaviour), so nobody is charged."}
        {draft.chargeCredits && exemptNote && ` ${exemptNote}: nobody is charged here — the prices apply only if that changes.`}
      </p>

      <FormField label="Default model" hint="Auto picks per question: the fast model for simple look-ups, the strong one for multi-step, write or analysis requests. Users can still pick a model themselves.">
        <Select value={draft.defaultModel} onValueChange={(value) => update({ defaultModel: value })}>
          <SelectTrigger className="w-full sm:w-96" aria-label="Default model" aria-invalid={Boolean(fieldError(errors, "defaultModel"))}>
            <SelectValue placeholder="Pick a default" />
          </SelectTrigger>
          <SelectContent>
            {draft.models.length > 1 && <SelectItem value={AUTO_MODEL}>Auto (recommended)</SelectItem>}
            {draft.models.map((model) => (
              <SelectItem key={model.ref} value={model.ref}>{model.label.trim() || model.ref} · {modelName(model.ref, choices)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldMessage message={fieldError(errors, "defaultModel")} />
      </FormField>

      <div className="grid gap-2">
        <div className="hidden grid-cols-[minmax(0,1fr)_9rem_6.5rem_8.5rem] gap-3 px-3 text-[11px] font-medium text-muted-foreground md:grid">
          <span>Model ({draft.models.length} of max {ASSISTANT_LIMITS.modelsMax} allowed)</span>
          <span>Shown to users as</span>
          <span>Price (sen)</span>
          <span>Auto role</span>
        </div>
        {rows.length === 0 && (
          <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
            No models yet — connect a provider and pick its models in Settings → AI provider.
          </p>
        )}
        {rows.map((row) => (
          <ModelRow
            key={row.ref}
            row={row}
            model={row.index >= 0 ? draft.models[row.index] : undefined}
            choices={choices}
            unavailable={unavailable.includes(row.ref)}
            canAdd={draft.models.length < ASSISTANT_LIMITS.modelsMax}
            typicalTokens={typicalTokens}
            free={Boolean(exemptNote) || !draft.chargeCredits}
            errors={errors}
            onToggle={(allowed) => toggle(row, allowed)}
            onPatch={(patch) => patchModel(row.index, patch)}
          />
        ))}
        <FieldMessage message={fieldError(errors, "models")} />
      </div>
    </div>
  );
}

function ModelRow({
  row,
  model,
  choices,
  unavailable,
  canAdd,
  typicalTokens,
  free,
  errors,
  onToggle,
  onPatch,
}: {
  row: Row;
  /** set when the model is allowed */
  model: ModelDraft | undefined;
  choices: AdminModelChoice[];
  unavailable: boolean;
  canAdd: boolean;
  typicalTokens: number;
  /** nobody pays on this assistant (credits off or every user exempt): no estimate in sen */
  free: boolean;
  errors: AssistantFieldError[];
  onToggle: (allowed: boolean) => void;
  onPatch: (patch: Partial<ModelDraft>) => void;
}) {
  const { choice } = row;
  const allowed = Boolean(model);
  const selectable = allowed || (Boolean(choice?.connected) && canAdd);
  const checkboxId = `model-${row.ref}`;
  const labelError = fieldError(errors, `models.${row.index}.label`);
  const priceError = fieldError(errors, `models.${row.index}.creditSenPer1k`);
  const price = model ? effectivePrice(model, choices) : null;
  const detectedTier: ModelTier = choice?.tier ?? "fast";
  return (
    <div className={cn("grid gap-2 rounded-md border px-3 py-2.5 md:grid-cols-[minmax(0,1fr)_9rem_6.5rem_8.5rem] md:items-start md:gap-3", allowed ? "bg-card" : "bg-muted/30")}>
      <div className="flex min-w-0 items-start gap-2.5">
        <Checkbox id={checkboxId} className="mt-0.5" checked={allowed} disabled={!selectable} onCheckedChange={(checked) => onToggle(checked === true)} />
        <div className="min-w-0">
          <label htmlFor={checkboxId} className={cn("block truncate text-sm", !selectable && "text-muted-foreground")}>
            {choice ? <>{choice.providerLabel} · <span className="font-mono text-xs">{choice.model}</span></> : <span className="font-mono text-xs">{row.ref}</span>}
          </label>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            {choice && <Badge variant="outline" className="h-4 px-1.5 text-[10px]">{TIER_LABEL[choice.tier]}{choice.tierSource === "unknown" ? "?" : ""}</Badge>}
            {unavailable && <Badge variant="outline" className="h-4 border-amber-300 bg-amber-50 px-1.5 text-[10px] text-amber-900">No longer offered</Badge>}
            {choice && !choice.connected && <span>Provider not connected</span>}
            {choice && <span>Platform {choice.platformPriceSenPer1k} sen</span>}
            {choice?.usd && <span>· cost ${choice.usd.prompt} / ${choice.usd.completion} per 1M</span>}
            {model && <span className="font-medium text-foreground">· {free ? "free for its users" : `${estimateLabel(price, typicalTokens)} per question`}</span>}
          </div>
        </div>
      </div>

      {model && (
        <>
          <div className="grid gap-1">
            <MobileCaption>Shown to users as</MobileCaption>
            <Input
              value={model.label}
              maxLength={ASSISTANT_LIMITS.modelLabelMax}
              className="h-8 text-xs"
              aria-label={`Label shown to users for ${row.ref}`}
              aria-invalid={Boolean(labelError)}
              placeholder="e.g. Fast"
              onChange={(event) => onPatch({ label: event.target.value })}
            />
            <FieldMessage message={labelError} />
          </div>
          <div className="grid gap-1">
            <MobileCaption>Price (sen / 1K tokens)</MobileCaption>
            <Input
              value={model.price}
              inputMode="numeric"
              className="h-8 text-xs"
              aria-label={`Price in sen per 1,000 tokens for ${row.ref}`}
              aria-invalid={Boolean(priceError)}
              placeholder={choice ? `Platform ${platformPrice(model, choice)}` : "Platform"}
              onChange={(event) => onPatch({ price: event.target.value })}
            />
            <FieldMessage message={priceError} />
          </div>
          <div className="grid gap-1">
            <MobileCaption>Auto role</MobileCaption>
            <Select value={model.tier || DETECTED_TIER} onValueChange={(value) => onPatch({ tier: value === DETECTED_TIER ? "" : (value as ModelTier) })}>
              <SelectTrigger size="sm" className="h-8 w-full text-xs" aria-label={`Auto role for ${row.ref}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DETECTED_TIER}>{TIER_LABEL[detectedTier]} ({choice?.tierSource === "unknown" ? "guessed" : "detected"})</SelectItem>
                <SelectItem value="fast">Fast</SelectItem>
                <SelectItem value="strong">Strong</SelectItem>
              </SelectContent>
            </Select>
            {/* a model id the platform does not recognise counts as Fast: say so, so a flagship gets tagged Strong (Q9) */}
            {choice?.tierSource === "unknown" && !model.tier && (
              <p className="text-[11px] leading-snug text-amber-700">Not recognised — counts as Fast. Pick Strong if it is a flagship model.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Column caption shown above a control on narrow screens (the table header is hidden there). */
function MobileCaption({ children }: { children: React.ReactNode }) {
  return <span className="text-[11px] text-muted-foreground md:hidden">{children}</span>;
}