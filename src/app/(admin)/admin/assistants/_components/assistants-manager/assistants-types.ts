/**
 * Assistants manager: editor draft state, draft ⇄ profile conversion, validation (the server's own
 * pure validator, validateProfilePatch) and the price / estimate helpers of the cards and the
 * Models & prices tab. Pure — no React, no fetch.
 */
import { Briefcase, Home, ShieldCheck, type LucideIcon } from "lucide-react";
import { creditsForTokens, isValidSenPer1k } from "@/lib/ai/providers/credit-pricing";
import { fallbackDefaultModel, isChoiceAllowed, validateProfilePatch } from "@/lib/ai/assistants/profiles";
import { assistantUsersExempt, exemptPriceLabel } from "@/lib/ai/assistants/types";
import type {
  AdminModelChoice, AssistantFieldError, AssistantKey, AssistantModel,
  AssistantProfile, AssistantProfilePatch, ConfirmChanges, ModelChoice, ModelRef, ModelTier,
} from "@/lib/ai/assistants/types";

/** Card icon per assistant. */
export const ASSISTANT_ICON: Record<AssistantKey, LucideIcon> = { ADMIN: ShieldCheck, AGENT: Briefcase, MEMBER: Home };

/** Settings sections that own the provider/keys and the approval rules (linked, never duplicated). */
export const AI_PROVIDER_SETTINGS_HREF = "/admin/settings#settings-ai-provider";
export const AI_PERMISSIONS_SETTINGS_HREF = "/admin/settings#settings-ai-permissions";
export const CREDITS_SETTINGS_HREF = "/admin/settings#settings-credits";

export const TIER_LABEL: Record<ModelTier, string> = { fast: "Fast", strong: "Strong" };
/** Label prefilled when a model is newly allowed. */
const TIER_DEFAULT_LABEL: Record<ModelTier, string> = { fast: "Fast", strong: "Best quality" };

// ---------------------------------------------------------------- draft

/** One allowed model while editing; `price` is the text of the override input ("" = platform price). */
export type ModelDraft = { ref: ModelRef; label: string; note?: string; price: string; tier: ModelTier | "" };

export type AssistantDraft = {
  enabled: boolean;
  name: string;
  greeting: string;
  instructions: string;
  starters: string[];
  tools: string[];
  models: ModelDraft[];
  defaultModel: ModelChoice;
  maxSteps: number;
  timeBudgetSec: number;
  chargeCredits: boolean;
  confirmChanges: ConfirmChanges;
};

export function draftFromProfile(profile: AssistantProfile): AssistantDraft {
  return {
    enabled: profile.enabled,
    name: profile.name,
    greeting: profile.greeting,
    instructions: profile.instructions,
    starters: [...profile.starters],
    tools: [...profile.tools],
    models: profile.models.map((model) => ({
      ref: model.ref,
      label: model.label,
      note: model.note,
      price: model.creditSenPer1k === null ? "" : String(model.creditSenPer1k),
      tier: model.tier ?? "",
    })),
    defaultModel: profile.defaultModel,
    maxSteps: profile.maxSteps,
    timeBudgetSec: profile.timeBudgetSec,
    chargeCredits: profile.chargeCredits,
    confirmChanges: profile.confirmChanges,
  };
}

/** The PUT body (an unparsable price stays NaN so validation reports it). */
export function patchFromDraft(draft: AssistantDraft): AssistantProfilePatch {
  const models: AssistantModel[] = draft.models.map((model) => ({
    ref: model.ref,
    label: model.label.trim(),
    ...(model.note ? { note: model.note } : {}),
    creditSenPer1k: model.price.trim() === "" ? null : Number(model.price),
    ...(model.tier ? { tier: model.tier } : {}),
  }));
  return {
    enabled: draft.enabled,
    name: draft.name.trim(),
    greeting: draft.greeting.trim(),
    instructions: draft.instructions.trim(),
    starters: draft.starters.map((starter) => starter.trim()),
    tools: draft.tools,
    models,
    defaultModel: draft.defaultModel,
    maxSteps: draft.maxSteps,
    timeBudgetSec: draft.timeBudgetSec,
    chargeCredits: draft.chargeCredits,
    confirmChanges: draft.confirmChanges,
  };
}

/** Field errors of a draft, from the same validator the API runs. */
export function validateDraft(profile: AssistantProfile, draft: AssistantDraft): AssistantFieldError[] {
  return validateProfilePatch(profile, patchFromDraft(draft)).errors;
}

/** A draft model for a newly allowed provider model. */
export function newModelDraft(choice: AdminModelChoice): ModelDraft {
  return { ref: choice.ref, label: TIER_DEFAULT_LABEL[choice.tier], price: "", tier: "" };
}

/** The default model after the allowed list changed: kept while still allowed, else Auto / the only model. */
export function fixDefaultModel(models: ModelDraft[], current: ModelChoice): ModelChoice {
  const allowed: AssistantModel[] = models.map((model) => ({ ref: model.ref, label: model.label, creditSenPer1k: null }));
  return isChoiceAllowed({ models: allowed }, current) ? current : fallbackDefaultModel(allowed);
}

export type EditorTab = "general" | "models" | "tools" | "behaviour";

/** The editor tab that shows a profile field ("models.1.label" → models). */
export function tabForField(field: string): EditorTab {
  const root = field.split(".")[0];
  if (root === "name" || root === "greeting" || root === "starters") return "general";
  if (root === "models" || root === "defaultModel") return "models";
  if (root === "tools") return "tools";
  return "behaviour";
}

/** First error message of a field (exact path), for inline display. */
export function fieldError(errors: AssistantFieldError[], field: string): string | undefined {
  return errors.find((error) => error.field === field)?.message;
}

// ---------------------------------------------------------------- prices and estimates

/** Platform price of a model for its Auto role on this assistant (the tagged role, else the detected one). */
export function platformPrice(model: Pick<ModelDraft, "tier">, choice: AdminModelChoice): number {
  return model.tier ? choice.platformPriceByTier[model.tier] : choice.platformPriceSenPer1k;
}

/** Effective price of an allowed model: valid override → platform price → null (model not offered). */
export function effectivePrice(model: Pick<ModelDraft, "ref" | "price" | "tier">, choices: AdminModelChoice[]): number | null {
  const typed = model.price.trim();
  if (typed !== "" && isValidSenPer1k(Number(typed))) return Number(typed);
  const choice = choices.find((item) => item.ref === model.ref);
  return choice ? platformPrice(model, choice) : null;
}

/** "≈ 5 sen" for one typical question at `senPer1k`. */
export function estimateLabel(senPer1k: number | null, tokens: number): string {
  if (senPer1k === null) return "—";
  return senPer1k === 0 ? "free" : `≈ ${creditsForTokens(tokens, senPer1k)} sen`;
}

/** Card price line: "1–3 sen / 1K tokens", or why nothing is charged (credits off, or every user exempt — NEW1). */
export function priceSummary(profile: AssistantProfile, choices: AdminModelChoice[], exemptRoles: readonly string[]): string {
  if (!profile.chargeCredits) return "Free — no credits charged";
  if (assistantUsersExempt(profile.key, exemptRoles)) return exemptPriceLabel([profile.key]);
  const prices = profile.models
    .map((model) => effectivePrice({ ref: model.ref, price: model.creditSenPer1k === null ? "" : String(model.creditSenPer1k), tier: model.tier ?? "" }, choices))
    .filter((price): price is number => price !== null);
  if (prices.length === 0) return "Price unknown";
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return `${low === high ? low : `${low}–${high}`} sen / 1K tokens`;
}

/** "MiniMax · MiniMax-M2" for a model reference (falls back to the raw reference). */
export function modelName(ref: ModelRef, choices: AdminModelChoice[]): string {
  const choice = choices.find((item) => item.ref === ref);
  return choice ? `${choice.providerLabel} · ${choice.model}` : ref;
}
