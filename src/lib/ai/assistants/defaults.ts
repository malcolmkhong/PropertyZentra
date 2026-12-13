/**
 * Built-in assistant defaults (DESIGN B1/B2) — client-safe. Persona and prompt text now live in
 * `src/lib/ai/prompts/{member,agent,admin}/`; everything here is the shipped default of an editable
 * profile field.
 */
import { toolsForRole } from "@/lib/ai/tools/catalog";
import { ASSISTANT_ACTOR_ROLE, type AssistantKey, type AssistantModel, type AssistantProfile, type ModelRef } from "./types";

export const ASSISTANT_DEFAULT_NAMES: Record<AssistantKey, string> = {
  ADMIN: "Console Assistant",
  AGENT: "Agent Assistant",
  MEMBER: "PropertyZentra Assistant",
};

/** Where each assistant appears (admin overview cards). */
export const ASSISTANT_PLACES: Record<AssistantKey, string> = {
  ADMIN: "Admin console",
  AGENT: "Agent portal",
  MEMBER: "Website + My Account",
};

/**
 * English greeting suggestions (placeholders on the admin page). A profile's greeting is "" by
 * default, which makes the dock show its own greeting in the user's language.
 */
export const ASSISTANT_GREETING_HINTS: Record<AssistantKey, string> = {
  ADMIN: "What do you need done on the platform today?",
  AGENT: "Ask about your listings, leads, enquiries or the market.",
  MEMBER: "Looking for a home? Ask me about listings, areas, prices or loans.",
};

/**
 * Tools the role can reach but that start switched off (shopping features belong to the member assistant).
 * The member assistant starts with every member tool on, including the listing page's requests
 * (viewing_request_create, enquiry_create); stored profiles pick up tools added later the same way
 * (profiles.ts parseTools: a tool missing from knownTools gets its default).
 */
const DEFAULT_OFF_TOOLS: Record<AssistantKey, readonly string[]> = {
  ADMIN: [],
  AGENT: ["saved_properties_list", "alerts_list", "alert_write"],
  MEMBER: [],
};

type AssistantLimits = Pick<AssistantProfile, "maxSteps" | "timeBudgetSec" | "chargeCredits" | "confirmChanges">;

const DEFAULT_LIMITS: Record<AssistantKey, AssistantLimits> = {
  ADMIN: { maxSteps: 12, timeBudgetSec: 200, chargeCredits: false, confirmChanges: "when_required" },
  AGENT: { maxSteps: 8, timeBudgetSec: 150, chargeCredits: true, confirmChanges: "always" },
  MEMBER: { maxSteps: 6, timeBudgetSec: 90, chargeCredits: true, confirmChanges: "always" },
};

/** Every tool the assistant's role can reach (catalog order). */
export function reachableToolNames(key: AssistantKey): string[] {
  return toolsForRole(ASSISTANT_ACTOR_ROLE[key]).map((tool) => tool.name);
}

export function isToolOnByDefault(key: AssistantKey, toolName: string): boolean {
  return !DEFAULT_OFF_TOOLS[key].includes(toolName);
}

export function defaultToolNames(key: AssistantKey): string[] {
  return reachableToolNames(key).filter((name) => isToolOnByDefault(key, name));
}

/** The platform model (Settings → AI provider) as an assistant's only model. */
export function platformAssistantModel(ref: ModelRef): AssistantModel {
  return { ref, label: "Standard", creditSenPer1k: null };
}

/** The shipped profile; models start with the platform model (none when no provider is set up yet). */
export function defaultAssistantProfile(key: AssistantKey, platformModel: ModelRef | null): AssistantProfile {
  const models = platformModel ? [platformAssistantModel(platformModel)] : [];
  return {
    key,
    enabled: true,
    name: ASSISTANT_DEFAULT_NAMES[key],
    greeting: "",
    instructions: "",
    starters: [],
    tools: defaultToolNames(key),
    models,
    defaultModel: models[0]?.ref ?? "",
    ...DEFAULT_LIMITS[key],
  };
}
