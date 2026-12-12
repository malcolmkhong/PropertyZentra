/**
 * Assistant profiles — pure and client-safe: parse the stored `aiAssistants` setting with defaults
 * (garbage never breaks the assistants), and validate an admin's edit with field messages
 * (DESIGN C3). The store (store.ts) adds what needs the database: which models are offered.
 */
import { isAiProviderId } from "@/lib/ai/providers/presets";
import { toolByName } from "@/lib/ai/tools/catalog";
import { isValidSenPer1k, MAX_SEN_PER_1K } from "@/lib/ai/providers/credit-pricing";
import { defaultAssistantProfile, isToolOnByDefault, platformAssistantModel, reachableToolNames } from "./defaults";
import {
  ASSISTANT_KEYS,
  ASSISTANT_LIMITS as LIMITS,
  AUTO_MODEL,
  type AssistantFieldError,
  type AssistantKey,
  type AssistantModel,
  type AssistantProfile,
  type AssistantsFile,
  type ModelChoice,
  type ModelRef,
  type StoredAssistantProfile,
} from "./types";

type Json = Record<string, unknown>;

const asObject = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const isText = (value: unknown): value is string => typeof value === "string";
const isWholeIn = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** "provider:model" with a provider of the registry. */
export function isModelRef(value: unknown): value is ModelRef {
  if (typeof value !== "string" || value.length > 240) return false;
  const separator = value.indexOf(":");
  return separator > 0 && value.slice(separator + 1).trim() !== "" && isAiProviderId(value.slice(0, separator));
}

export function maxStepsFor(key: AssistantKey): number {
  return key === "ADMIN" ? LIMITS.adminStepsMax : LIMITS.stepsMax;
}

/** Auto is offered when the assistant allows more than one model. */
export function isChoiceAllowed(profile: Pick<AssistantProfile, "models">, choice: unknown): choice is ModelChoice {
  if (choice === AUTO_MODEL) return profile.models.length > 1;
  return profile.models.some((model) => model.ref === choice);
}

/** The default when none is saved: Auto for several models, else the only one. */
export function fallbackDefaultModel(models: AssistantModel[]): ModelChoice {
  return models.length > 1 ? AUTO_MODEL : (models[0]?.ref ?? "");
}

// ---------------------------------------------------------------- parse (lenient)

function parseModel(raw: unknown): AssistantModel | null {
  const model = asObject(raw);
  if (!isModelRef(model.ref)) return null;
  const label = isText(model.label) && model.label.trim() ? model.label.trim().slice(0, LIMITS.modelLabelMax) : "Standard";
  return {
    ref: model.ref,
    label,
    ...(isText(model.note) && model.note.trim() ? { note: model.note.trim().slice(0, LIMITS.modelNoteMax) } : {}),
    creditSenPer1k: isValidSenPer1k(model.creditSenPer1k) ? model.creditSenPer1k : null,
    ...(model.tier === "fast" || model.tier === "strong" ? { tier: model.tier } : {}),
  };
}

/** Enabled tools: the stored list for tools that existed at save time, the default state for newer catalog tools. */
function parseTools(key: AssistantKey, stored: Json, fallback: string[]): { tools: string[]; knownTools: string[] } {
  const reachable = reachableToolNames(key);
  if (!Array.isArray(stored.tools)) return { tools: fallback, knownTools: reachable };
  const enabled = new Set(stored.tools.filter(isText));
  const known = new Set(Array.isArray(stored.knownTools) ? stored.knownTools.filter(isText) : reachable);
  const tools = reachable.filter((name) => (known.has(name) ? enabled.has(name) : isToolOnByDefault(key, name)));
  return { tools: tools.length > 0 ? tools : fallback, knownTools: reachable };
}

/** One stored profile over the defaults: every invalid or missing field takes its default value. */
export function parseProfile(key: AssistantKey, raw: unknown, platformModel: ModelRef | null): StoredAssistantProfile {
  const base = defaultAssistantProfile(key, platformModel);
  const stored = asObject(raw);
  const seen = new Set<string>();
  const parsedModels = (Array.isArray(stored.models) ? stored.models : [])
    .map(parseModel)
    .filter((model): model is AssistantModel => model !== null && !seen.has(model.ref) && Boolean(seen.add(model.ref)))
    .slice(0, LIMITS.modelsMax);
  const models = parsedModels.length > 0 ? parsedModels : platformModel ? [platformAssistantModel(platformModel)] : [];
  const starters = Array.isArray(stored.starters)
    ? stored.starters.filter(isText).map((s) => s.trim()).filter(Boolean).slice(0, LIMITS.startersMax).map((s) => s.slice(0, LIMITS.starterMax))
    : base.starters;
  const profile: StoredAssistantProfile = {
    key,
    enabled: typeof stored.enabled === "boolean" ? stored.enabled : base.enabled,
    name: isText(stored.name) && stored.name.trim().length >= LIMITS.nameMin ? stored.name.trim().slice(0, LIMITS.nameMax) : base.name,
    greeting: isText(stored.greeting) ? stored.greeting.trim().slice(0, LIMITS.greetingMax) : base.greeting,
    instructions: isText(stored.instructions) ? stored.instructions.slice(0, LIMITS.instructionsMax) : base.instructions,
    starters,
    ...parseTools(key, stored, base.tools),
    models,
    defaultModel: isChoiceAllowed({ models }, stored.defaultModel) ? stored.defaultModel : fallbackDefaultModel(models),
    maxSteps: isWholeIn(stored.maxSteps, LIMITS.stepsMin, maxStepsFor(key)) ? stored.maxSteps : base.maxSteps,
    timeBudgetSec: isWholeIn(stored.timeBudgetSec, LIMITS.timeBudgetMin, LIMITS.timeBudgetMax) ? stored.timeBudgetSec : base.timeBudgetSec,
    chargeCredits: typeof stored.chargeCredits === "boolean" ? stored.chargeCredits : base.chargeCredits,
    confirmChanges: stored.confirmChanges === "always" || stored.confirmChanges === "when_required" ? stored.confirmChanges : base.confirmChanges,
  };
  if (isText(stored.updatedAt)) profile.updatedAt = stored.updatedAt;
  if (isText(stored.updatedBy)) profile.updatedBy = stored.updatedBy;
  return profile;
}

/** The `aiAssistants` setting with defaults; missing, invalid or partial JSON never fails. */
export function parseAssistants(raw: string | null | undefined, platformModel: ModelRef | null): AssistantsFile {
  let stored: Json = {};
  try {
    stored = asObject(asObject(raw ? JSON.parse(raw) : {}).assistants);
  } catch {
    stored = {};
  }
  const assistants = Object.fromEntries(ASSISTANT_KEYS.map((key) => [key, parseProfile(key, stored[key], platformModel)])) as AssistantsFile["assistants"];
  return { version: 1, assistants };
}

/** The profile without storage bookkeeping. */
export function toProfile(stored: StoredAssistantProfile): AssistantProfile {
  const { knownTools: _knownTools, ...profile } = stored;
  void _knownTools;
  return profile;
}

// ---------------------------------------------------------------- validate (strict)

const EDITABLE_FIELDS = ["enabled", "name", "greeting", "instructions", "starters", "tools", "models", "defaultModel", "maxSteps", "timeBudgetSec", "chargeCredits", "confirmChanges"] as const;
type EditableField = (typeof EDITABLE_FIELDS)[number];
const SERVER_FIELDS = new Set(["key", "updatedAt", "updatedBy", "knownTools"]);

export type ProfileValidation = { profile: AssistantProfile; errors: AssistantFieldError[]; changed: EditableField[] };

function validateModels(raw: unknown, errors: AssistantFieldError[]): AssistantModel[] | null {
  if (!Array.isArray(raw)) {
    errors.push({ field: "models", message: "Models must be a list" });
    return null;
  }
  if (raw.length < LIMITS.modelsMin || raw.length > LIMITS.modelsMax) {
    errors.push({ field: "models", message: `Allow ${LIMITS.modelsMin} to ${LIMITS.modelsMax} models` });
  }
  const seen = new Set<string>();
  const models: AssistantModel[] = [];
  raw.forEach((item, index) => {
    const model = asObject(item);
    const at = (name: string) => `models.${index}.${name}`;
    const before = errors.length;
    if (!isModelRef(model.ref)) errors.push({ field: at("ref"), message: "Choose a model of a provider in Settings → AI provider (provider:model)" });
    else if (seen.has(model.ref)) errors.push({ field: at("ref"), message: `${model.ref} is listed twice` });
    const label = isText(model.label) ? model.label.trim() : "";
    if (!label || label.length > LIMITS.modelLabelMax) errors.push({ field: at("label"), message: `The name shown to users must be 1 to ${LIMITS.modelLabelMax} characters` });
    if (model.note !== undefined && model.note !== null && (!isText(model.note) || model.note.trim().length > LIMITS.modelNoteMax)) {
      errors.push({ field: at("note"), message: `The description must be at most ${LIMITS.modelNoteMax} characters` });
    }
    const price = model.creditSenPer1k ?? null;
    if (price !== null && !isValidSenPer1k(price)) {
      errors.push({ field: at("creditSenPer1k"), message: `The price must be a whole number of sen per 1K tokens from 0 to ${MAX_SEN_PER_1K}, or empty for the platform price` });
    }
    if (model.tier !== undefined && model.tier !== null && model.tier !== "fast" && model.tier !== "strong") {
      errors.push({ field: at("tier"), message: "Auto role must be fast or strong" });
    }
    if (errors.length > before || !isModelRef(model.ref)) return;
    seen.add(model.ref);
    const note = isText(model.note) ? model.note.trim() : "";
    models.push({
      ref: model.ref,
      label,
      ...(note ? { note } : {}),
      creditSenPer1k: price as number | null,
      ...(model.tier === "fast" || model.tier === "strong" ? { tier: model.tier } : {}),
    });
  });
  return models;
}

function validateStarters(raw: unknown, errors: AssistantFieldError[]): string[] | null {
  if (!Array.isArray(raw) || !raw.every(isText)) {
    errors.push({ field: "starters", message: "Suggested questions must be a list of texts" });
    return null;
  }
  const starters = raw.map((s) => s.trim());
  if (starters.length > LIMITS.startersMax) errors.push({ field: "starters", message: `At most ${LIMITS.startersMax} suggested questions` });
  starters.forEach((s, index) => {
    if (!s || s.length > LIMITS.starterMax) errors.push({ field: `starters.${index}`, message: `Each suggested question must be 1 to ${LIMITS.starterMax} characters` });
  });
  return starters;
}

function validateTools(key: AssistantKey, raw: unknown, errors: AssistantFieldError[]): string[] | null {
  if (!Array.isArray(raw) || !raw.every(isText)) {
    errors.push({ field: "tools", message: "Tools must be a list of tool names" });
    return null;
  }
  const reachable = reachableToolNames(key);
  const unknown = raw.filter((name) => !toolByName(name));
  const unreachable = raw.filter((name) => toolByName(name) && !reachable.includes(name));
  if (unknown.length > 0) errors.push({ field: "tools", message: `Unknown tools: ${unknown.join(", ")}` });
  if (unreachable.length > 0) errors.push({ field: "tools", message: `Not available to this assistant's role: ${unreachable.join(", ")}` });
  const tools = reachable.filter((name) => raw.includes(name));
  if (tools.length === 0 && unknown.length + unreachable.length === 0) errors.push({ field: "tools", message: "Switch on at least one tool" });
  return tools;
}

/**
 * Apply an admin's edit to the current profile: every given field must be valid (nothing is
 * silently corrected), unknown fields are refused. `changed` lists the fields whose value changed.
 */
export function validateProfilePatch(current: AssistantProfile, patch: unknown): ProfileValidation {
  const errors: AssistantFieldError[] = [];
  const input = asObject(patch);
  if (patch === null || typeof patch !== "object" || Array.isArray(patch)) errors.push({ field: "", message: "Send the profile fields as a JSON object" });
  const next: AssistantProfile = { ...current };
  for (const field of Object.keys(input)) {
    if (!SERVER_FIELDS.has(field) && !(EDITABLE_FIELDS as readonly string[]).includes(field)) errors.push({ field, message: `Unknown field "${field}"` });
  }
  const has = (field: EditableField) => input[field] !== undefined;

  for (const field of ["enabled", "chargeCredits"] as const) {
    if (!has(field)) continue;
    if (typeof input[field] === "boolean") next[field] = input[field] as boolean;
    else errors.push({ field, message: "Must be on or off (true / false)" });
  }
  if (has("name")) {
    const name = isText(input.name) ? input.name.trim() : "";
    if (name.length < LIMITS.nameMin || name.length > LIMITS.nameMax) errors.push({ field: "name", message: `Display name must be ${LIMITS.nameMin} to ${LIMITS.nameMax} characters` });
    else next.name = name;
  }
  if (has("greeting")) {
    const greeting = isText(input.greeting) ? input.greeting.trim() : null;
    if (greeting === null || greeting.length > LIMITS.greetingMax) errors.push({ field: "greeting", message: `Greeting must be at most ${LIMITS.greetingMax} characters (empty = built-in greeting)` });
    else next.greeting = greeting;
  }
  if (has("instructions")) {
    if (!isText(input.instructions) || input.instructions.length > LIMITS.instructionsMax) errors.push({ field: "instructions", message: `Extra instructions must be at most ${LIMITS.instructionsMax.toLocaleString("en-MY")} characters` });
    else next.instructions = input.instructions.trim();
  }
  if (has("starters")) next.starters = validateStarters(input.starters, errors) ?? next.starters;
  if (has("tools")) next.tools = validateTools(current.key, input.tools, errors) ?? next.tools;
  if (has("models")) next.models = validateModels(input.models, errors) ?? next.models;
  if (has("defaultModel")) next.defaultModel = isText(input.defaultModel) ? input.defaultModel : "";
  const modelErrors = errors.some((error) => error.field.startsWith("models"));
  if (!modelErrors && !isChoiceAllowed(next, next.defaultModel)) {
    if (has("defaultModel") || has("models")) {
      const message = next.defaultModel === AUTO_MODEL ? "Auto needs at least two allowed models" : "The default model must be one of the allowed models (or Auto)";
      errors.push({ field: "defaultModel", message });
    }
  }
  if (has("maxSteps")) {
    const max = maxStepsFor(current.key);
    if (isWholeIn(input.maxSteps, LIMITS.stepsMin, max)) next.maxSteps = input.maxSteps;
    else errors.push({ field: "maxSteps", message: `Maximum steps must be a whole number from ${LIMITS.stepsMin} to ${max}` });
  }
  if (has("timeBudgetSec")) {
    if (isWholeIn(input.timeBudgetSec, LIMITS.timeBudgetMin, LIMITS.timeBudgetMax)) next.timeBudgetSec = input.timeBudgetSec;
    else errors.push({ field: "timeBudgetSec", message: `Time limit must be ${LIMITS.timeBudgetMin} to ${LIMITS.timeBudgetMax} seconds` });
  }
  if (has("confirmChanges")) {
    if (input.confirmChanges === "always" || input.confirmChanges === "when_required") next.confirmChanges = input.confirmChanges;
    else errors.push({ field: "confirmChanges", message: "Ask before every change must be always or when_required" });
  }
  const changed = EDITABLE_FIELDS.filter((field) => JSON.stringify(next[field]) !== JSON.stringify(current[field]));
  return { profile: next, errors, changed };
}
