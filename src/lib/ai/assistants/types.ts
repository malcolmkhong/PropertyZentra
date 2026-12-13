/**
 * Assistants contract (DESIGN F2/F6) — client-safe types and constants shared by the assistant core,
 * the chat engine and API, the dock and the admin Assistants page. No server imports here.
 *
 * Three assistants share one engine: ADMIN (Console Assistant, /admin), AGENT (Agent Assistant,
 * /agent) and MEMBER (PropertyZentra Assistant, public pages + /account). Profiles live in one Setting row
 * (`aiAssistants`); prices fall back to the platform prices of Settings → AI provider (W5).
 */
import type { CatalogRole, MatrixDecision } from "@/lib/ai/permission-catalog";
import type { CreditPriceSource, ModelRef, ModelTier, ModelTierSource } from "@/lib/ai/providers/credit-pricing";

export type { ModelRef, ModelTier } from "@/lib/ai/providers/credit-pricing";

// ---------------------------------------------------------------- keys and roles

export type AssistantKey = "ADMIN" | "AGENT" | "MEMBER";
export const ASSISTANT_KEYS: readonly AssistantKey[] = ["ADMIN", "AGENT", "MEMBER"];

export function isAssistantKey(value: unknown): value is AssistantKey {
  return typeof value === "string" && (ASSISTANT_KEYS as readonly string[]).includes(value);
}

/** Lower-case form used in URLs and request bodies (`assistant: "member"`). */
export type AssistantSlug = "admin" | "agent" | "member";

/** "member" / "MEMBER" → "MEMBER"; anything else → null. */
export function parseAssistantKey(value: unknown): AssistantKey | null {
  const upper = typeof value === "string" ? value.trim().toUpperCase() : "";
  return isAssistantKey(upper) ? upper : null;
}

/** The role an assistant's tools run as (tool reach and ownership rules of that role). */
export type ActorRole = CatalogRole;
export const ASSISTANT_ACTOR_ROLE: Record<AssistantKey, ActorRole> = { ADMIN: "ADMIN", AGENT: "AGENT", MEMBER: "USER" };

/** The account roles that chat with an assistant (staff also use the member assistant on the public site). */
export const ASSISTANT_USER_ROLES: Record<AssistantKey, ActorRole[]> = { ADMIN: ["ADMIN"], AGENT: ["AGENT"], MEMBER: ["USER", "AGENT", "ADMIN"] };

/** Every role that chats with this assistant is exempt from credits (Settings → Credits & payments) — nobody pays there (NEW1). */
export function assistantUsersExempt(key: AssistantKey, exemptRoles: readonly string[]): boolean {
  return ASSISTANT_USER_ROLES[key].every((role) => exemptRoles.includes(role));
}

const EXEMPT_USERS: Record<AssistantKey, string> = { ADMIN: "admins", AGENT: "agents", MEMBER: "everyone" };

/** "Free for agents (exempt in Credits & payments)" — the price line of assistants whose users are all exempt. */
export function exemptPriceLabel(keys: AssistantKey[]): string {
  const who = keys.includes("MEMBER") ? EXEMPT_USERS.MEMBER : keys.map((key) => EXEMPT_USERS[key]).join(" and ");
  return `Free for ${who} (exempt in Credits & payments)`;
}

/** The signed-in account as far as assistant routing / eligibility needs it. */
export type AssistantUser = { role: ActorRole; agentStatus?: string | null; status?: string | null };

// ---------------------------------------------------------------- models

/**
 * The "Auto" choice of the model selector (owner decision 5): the server picks the fast or the strong
 * allowed model per question. Used as `model` in POST /api/ai/chat, `selectedModel` in capabilities
 * and as `defaultModel` of a profile that allows more than one model.
 */
export const AUTO_MODEL = "auto";
export type AutoModel = typeof AUTO_MODEL;
/** A concrete model reference ("provider:model") or Auto. */
export type ModelChoice = ModelRef | AutoModel;

/** One model an assistant may use (stored in the profile). */
export type AssistantModel = {
  ref: ModelRef;
  /** shown to users ("Fast", "Best quality") */
  label: string;
  note?: string;
  /** assistant price override in sen per 1K tokens; null = the platform price */
  creditSenPer1k: number | null;
  /** role in Auto routing; omitted = derived from the model id / USD price (modelTier) */
  tier?: ModelTier;
};

/** Why Auto picked a model — stored with the reply so the usage line can explain it. */
export type AutoRouteReason =
  | "simple_lookup"
  | "write_request"
  | "multi_step"
  | "analysis"
  | "long_message"
  | "follow_up_of_strong"
  | "only_one_tier"
  | "default";

export type ModelSelection = {
  /** what the user (or the stored preference) asked for */
  requested: ModelChoice;
  /** the model the reply runs on */
  model: ModelRef;
  auto: boolean;
  tier: ModelTier;
  /** Auto: why this tier was chosen; empty for a manual choice */
  reasons: AutoRouteReason[];
  /** set when the requested model is no longer allowed and the default was used instead */
  fallback?: "model_not_allowed" | "no_preference";
};

/** A model as offered to users in the selector (capabilities API). */
export type AssistantModelOption = {
  ref: ModelRef;
  label: string;
  note?: string;
  tier: ModelTier;
  /** effective price for this assistant (override → platform → tier default / cost) */
  priceSenPer1k: number;
  /** ≈ credits for a typical question (median tokens × price) */
  estimateSen: number;
  /** tokens of a typical question (median of the last 30 days) — shown instead of prices to users who pay nothing */
  estimateTokens: number;
};

// ---------------------------------------------------------------- profiles

export type ConfirmChanges = "always" | "when_required";

export type AssistantProfile = {
  key: AssistantKey;
  enabled: boolean;
  name: string;
  /** "" = the dock's built-in greeting in the user's language */
  greeting: string;
  /** appended after the built-in persona ("House rules from the administrator") */
  instructions: string;
  /** suggested questions, ≤ 4; [] = the dock's built-in suggestions in the user's language */
  starters: string[];
  /** enabled tool names; the engine intersects them with the actor role's reach */
  tools: string[];
  /** 1..8 */
  models: AssistantModel[];
  /** one of `models[].ref`, or AUTO_MODEL when more than one model is allowed */
  defaultModel: ModelChoice;
  /** 1..12 (ADMIN 1..16) */
  maxSteps: number;
  /** 30..240 */
  timeBudgetSec: number;
  chargeCredits: boolean;
  confirmChanges: ConfirmChanges;
  updatedAt?: string;
  updatedBy?: string;
};

/** Setting row `aiAssistants` (group ai). */
export const ASSISTANTS_SETTING_KEY = "aiAssistants";
/**
 * A profile as stored: `knownTools` lists the catalog tools that existed when it was saved, so a tool
 * added to the catalog later joins the assistant in its default state (DESIGN B2).
 */
export type StoredAssistantProfile = AssistantProfile & { knownTools?: string[] };
export type AssistantsFile = { version: 1; assistants: Record<AssistantKey, StoredAssistantProfile> };

/** Validation limits (DESIGN C3), shared by the server validator and the admin form. */
export const ASSISTANT_LIMITS = {
  nameMin: 2,
  nameMax: 40,
  greetingMax: 200,
  instructionsMax: 4000,
  startersMax: 4,
  starterMax: 120,
  modelsMin: 1,
  modelsMax: 8,
  modelLabelMax: 40,
  modelNoteMax: 120,
  priceMin: 0,
  priceMax: 1000,
  stepsMin: 1,
  stepsMax: 12,
  adminStepsMax: 16,
  timeBudgetMin: 30,
  timeBudgetMax: 240,
} as const;

/** Editable fields of PUT /api/admin/assistants/[key] (every field optional; key/updatedAt/updatedBy are server-owned). */
export type AssistantProfilePatch = Partial<Omit<AssistantProfile, "key" | "updatedAt" | "updatedBy">>;

/** A field-level validation error (`field` is a profile path such as "models.1.creditSenPer1k"). */
export type AssistantFieldError = { field: string; message: string };

// ---------------------------------------------------------------- actions (confirmation cards)

export type ActionState = "PROPOSED" | "PENDING" | "APPROVED" | "REJECTED" | "FAILED" | "CANCELLED" | "EXPIRED";
export const ACTION_STATES: readonly ActionState[] = ["PROPOSED", "PENDING", "APPROVED", "REJECTED", "FAILED", "CANCELLED", "EXPIRED"];
export type ActionDecision = "confirm" | "submit" | "cancel" | "withdraw" | "approve" | "deny";

/** Live status of one card (GET /api/ai/chat/actions). */
export type ActionStatus = {
  id: string;
  state: ActionState;
  outcome: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  /** PENDING since ("Submitted 10:42") */
  submittedAt?: string | null;
  /** a secret created by the action (new API key, temporary password): returned once (first read after APPROVED), then null */
  secret?: string | null;
};

/** One field of a card's changes table (same shape as ActionChange of src/lib/ai/tools/preview.ts). */
export type ActionChangeView = { field: string; label: string; before: string | null; after: string | null };

/** previewAction's result as shown on the card (ActionPreview without ok / errors / checked). */
export type ActionPreviewView = { target?: { label: string; href?: string }; changes: ActionChangeView[]; notes: string[] };

/**
 * A change the AI prepared: stored on the step record (`ToolRecord.action`), in the reply's
 * `actions[]` and in the stream event `{ type: "action_proposed", action }`.
 */
export type ActionProposal = {
  approvalId: string;
  state: ActionState;
  tool: string;
  title: string;
  /** APPROVAL in the matrix → "Submit for approval"; ALLOWED → "Confirm" */
  needsApproval: boolean;
  preview: ActionPreviewView;
  /** suspend user / revoke key / cancel subscription …: Approve asks once more */
  sensitive?: boolean;
  createdAt: string;
};

// ---------------------------------------------------------------- chat API (GET /api/ai/chat/capabilities?assistant=)

/** The `assistant` block of the capabilities response. */
export type CapabilitiesAssistant = {
  key: AssistantKey;
  name: string;
  greeting: string;
  starters: string[];
  models: AssistantModelOption[];
  selectedModel: ModelChoice;
  enabled: boolean;
};

/** ChatMessage meta.feedback (PUT /api/ai/chat/messages/[id]/feedback). */
export type MessageFeedback = "up" | "down";

// ---------------------------------------------------------------- usage (per reply and per session)

/** `usage` of a reply (stream `message` event and ChatMessage meta.usage). */
export type ChatUsage = {
  /** model id as sent to the provider */
  model: string;
  modelRef: ModelRef;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  /** null when the reply was not charged (exempt role, credits off, free assistant) */
  creditsSen: number | null;
  priceSenPer1k: number | null;
  costUsd: number;
  /** present when the user chose Auto */
  auto?: { tier: ModelTier; reasons: AutoRouteReason[] };
  /** one of the user's free messages of the day (creditsSen 0) */
  free?: boolean;
  /** prompt tokens the provider read from its prompt cache (part of promptTokens), when it reports them */
  cachedTokens?: number;
};

/** Running totals of a session (ChatSession columns). */
export type SessionUsage = { promptTokens: number; completionTokens: number; creditsSen: number; costUsd: number };

// ---------------------------------------------------------------- billing

export type AssistantPriceSource = "assistant" | CreditPriceSource;

export type AssistantBilling = {
  /** credits are taken for this user on this assistant */
  charged: boolean;
  creditsEnabled: boolean;
  exempt: boolean;
  senPer1k: number;
  source: AssistantPriceSource;
  /** balance needed before a turn starts (0 when not charged) */
  minimumBalanceSen: number;
};

// ---------------------------------------------------------------- admin API (GET /api/admin/assistants)

export type AdminAssistantTool = {
  name: string;
  title: string;
  catalogId: string;
  /** permission matrix decision (Settings → AI permissions) */
  decision: MatrixDecision;
  enabled: boolean;
  /** on in the shipped defaults */
  defaultOn: boolean;
};

export type AdminModelChoice = {
  ref: ModelRef;
  providerId: string;
  providerLabel: string;
  model: string;
  /** provider has a saved key and is connected */
  connected: boolean;
  tier: ModelTier;
  /** known: recognised model family; price: from its USD price; unknown: a guess (fast) — the admin should set the Auto role */
  tierSource: ModelTierSource;
  /** platform price (Settings → AI provider) */
  platformPriceSenPer1k: number;
  platformPriceSource: CreditPriceSource;
  /** platform price when an assistant tags the model with this Auto role (differs from the above only without an admin price) */
  platformPriceByTier: Record<ModelTier, number>;
  /** USD per 1M tokens when known */
  usd: { prompt: number; completion: number } | null;
};

export type AssistantUsage30d = { messages: number; tokens: number; creditsSen: number; costUsd: number };

export type AdminAssistantView = {
  profile: AssistantProfile;
  actorRole: ActorRole;
  tools: AdminAssistantTool[];
  /** allowed models no longer offered by a connected provider */
  unavailableModels: ModelRef[];
  usage30d: AssistantUsage30d;
  /** median tokens per reply over the last 30 days (design default before there is data) — the "≈ per question" basis */
  typicalTokens: number;
};

/** `exemptRoles`: roles exempt from credits (creditsExemptRoles) — assistants whose users are all exempt charge nobody. */
export type AdminAssistantsResponse = { assistants: AdminAssistantView[]; models: AdminModelChoice[]; exemptRoles: string[] };
