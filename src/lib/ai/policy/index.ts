/**
 * [INPUT]: depends on Prisma User/Setting rows, assistant routing/profile, tool catalog, permission catalog and AI limits
 * [OUTPUT]: exports ActorPolicy, PolicyResolution, ToolAuthorization, resolvePolicy, authorizeToolForPolicy, authorizeStoredTool, actionArgsHash, actionAssistant and policy failure helpers
 * [POS]: central authorization policy kernel for chat turns, block events and stored AI actions; the only source of actor role, tool reach, LPEPH, matrix and quota key decisions
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createHash } from "node:crypto";
import { db } from "@/lib/core/db";
import { isLicenseVerificationActive, type Role } from "@/lib/auth/permissions";
import { assistantAccess, type AssistantAccessDenial } from "@/lib/ai/assistants/routing";
import { readAssistantProfile } from "@/lib/ai/assistants/store";
import { ASSISTANT_ACTOR_ROLE, type ActorRole, type AssistantKey, type AssistantProfile } from "@/lib/ai/assistants/types";
import { toolByName, toolsForRole, type ToolDef, type ToolEffect } from "@/lib/ai/tools/catalog";
import { catalogItem, DEFAULT_MATRIX, MATRIX_SETTING_KEY, parseMatrix, type CatalogItem, type MatrixDecision } from "@/lib/ai/permission-catalog";
import { guessHumanOnlyAction, humanPathFor } from "@/lib/ai/permission-catalog";
import { SETTINGS_SECTIONS, pageLabel } from "@/lib/ai/page-links";
import { resolveLimitKey, type AssistantKeyForLimits } from "@/features/ai-limits";
import type { ToolArgs } from "@/lib/ai/tools/executors/types";

/** Bump when the policy semantics change. Stored actions keep the version they were proposed under. */
export const POLICY_VERSION = "2026-12-20.1";

export type PolicyFailureCode =
  | "ACCOUNT_INACTIVE"
  | "ASSISTANT_NOT_ALLOWED"
  | "ASSISTANT_OFF"
  | "UNKNOWN_TOOL"
  | "ROLE_NOT_ALLOWED"
  | "TOOL_DISABLED"
  | "LICENSE_REQUIRED"
  | "FORBIDDEN"
  | "INVALID_AUTHORIZATION"
  | "ARGS_TAMPERED";

export type PolicyAccount = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: string;
  agentStatus: string;
  licenseVerificationStatus: string;
  licenseVerificationExpiresAt: Date | null;
};

/** Fresh, server-side authority snapshot for one account + assistant pair. */
export type ActorPolicy = {
  policyVersion: string;
  user: PolicyAccount;
  assistant: AssistantKey;
  actorRole: ActorRole;
  profile: AssistantProfile;
  enabledToolNames: readonly string[];
  matrix: Record<string, MatrixDecision>;
  limitKey: string;
  licenseActive: boolean;
};

export type PolicyResolution =
  | { ok: true; policy: ActorPolicy }
  | { ok: false; code: PolicyFailureCode; message: string; user?: PolicyAccount };

export type ToolAuthorization =
  | {
      ok: true;
      policy: ActorPolicy;
      tool: ToolDef;
      item?: CatalogItem;
      decision: "ALLOWED" | "APPROVAL";
      label: string;
      effect: ToolEffect;
    }
  | {
      ok: false;
      code: PolicyFailureCode;
      reason: string;
      tool?: ToolDef;
      item?: CatalogItem;
      danger?: boolean;
      label?: string;
    };

export type StoredActionLike = {
  tool: string;
  catalogId?: string;
  role?: ActorRole;
  assistant?: AssistantKey;
  argsHash?: string;
};

const ACCOUNT_DENIAL_TEXT: Record<AssistantAccessDenial, string> = {
  suspended: "This account has been suspended.",
  not_admin: "The Console Assistant is for administrators only.",
  not_approved_agent: "The Agent Assistant is for approved agents only.",
};

/** Actor role for an assistant key — one map for every server path. */
export function assistantRole(assistant: AssistantKey): ActorRole {
  return ASSISTANT_ACTOR_ROLE[assistant];
}

/** The assistant a stored request came from; older rows have no explicit assistant and derive it from the actor role. */
export function actionAssistant(payload: Pick<StoredActionLike, "assistant" | "role">): AssistantKey {
  if (payload.assistant) return payload.assistant;
  return payload.role === "AGENT" ? "AGENT" : payload.role === "ADMIN" ? "ADMIN" : "MEMBER";
}

/** Stable SHA-256 over the tool name + canonical JSON args; binds an approval to the request it showed. */
export function actionArgsHash(tool: string, args: ToolArgs): string {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, item]) => [key, canonical(item)]),
      );
    }
    return value;
  };
  return createHash("sha256").update(`${tool}\n${JSON.stringify(canonical(args ?? {}))}`).digest("hex");
}

export async function resolvePolicy(userId: string, assistant: AssistantKey): Promise<PolicyResolution> {
  const row = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      agentStatus: true,
      licenseVerificationStatus: true,
      licenseVerificationExpiresAt: true,
    },
  });
  if (!row) return { ok: false, code: "ACCOUNT_INACTIVE", message: "Authentication required" };
  const user: PolicyAccount = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: (row.role as Role) || "USER",
    status: row.status,
    agentStatus: row.agentStatus,
    licenseVerificationStatus: row.licenseVerificationStatus,
    licenseVerificationExpiresAt: row.licenseVerificationExpiresAt,
  };
  if (user.status !== "ACTIVE") {
    return { ok: false, code: "ACCOUNT_INACTIVE", message: ACCOUNT_DENIAL_TEXT.suspended, user };
  }
  const denial = assistantAccess({ role: user.role, agentStatus: user.agentStatus, status: user.status }, assistant);
  if (denial) {
    return { ok: false, code: "ASSISTANT_NOT_ALLOWED", message: ACCOUNT_DENIAL_TEXT[denial], user };
  }

  const profile = await readAssistantProfile(assistant);
  if (!profile.enabled) {
    return { ok: false, code: "ASSISTANT_OFF", message: `The ${profile.name} is switched off.`, user };
  }

  const [matrixRow, limitKey] = await Promise.all([
    db.setting.findUnique({ where: { key: MATRIX_SETTING_KEY }, select: { value: true } }),
    resolveLimitKey(user.id, assistant as AssistantKeyForLimits),
  ]);
  const actorRole = assistantRole(assistant);
  const enabledToolNames = toolsForRole(actorRole)
    .filter((tool) => profile.tools.includes(tool.name))
    .map((tool) => tool.name);
  const licenseActive = actorRole !== "AGENT" || isLicenseVerificationActive(user);

  return {
    ok: true,
    policy: {
      policyVersion: POLICY_VERSION,
      user,
      assistant,
      actorRole,
      profile,
      enabledToolNames,
      matrix: parseMatrix(matrixRow?.value),
      limitKey,
      licenseActive,
    },
  };
}

function unknownActionReason(requested: string, role: ActorRole): string {
  const humanOnly = guessHumanOnlyAction(requested);
  if (humanOnly) return `"${humanOnly.label}" is done by a person, not by the assistant — ${humanPathFor(humanOnly, role)}.`;
  return "The assistant has no action for that. It may be something only a person can do in the admin screens.";
}

function switchedOffReason(tool: ToolDef, role: ActorRole): string {
  return role === "ADMIN"
    ? `"${tool.title}" is switched off for this assistant. An administrator can switch it on in ${pageLabel("/admin/assistants")}.`
    : `This assistant cannot "${tool.title}" here.`;
}

function forbiddenReason(tool: ToolDef, role: ActorRole, item: CatalogItem | undefined): string {
  if (item?.danger) return `"${tool.title}" is done by a person, not by the assistant — ${humanPathFor(item, role)}.`;
  return role === "ADMIN"
    ? `The assistant is not allowed to "${tool.title}". An administrator can change that in ${SETTINGS_SECTIONS.aiPermissions}, or do it in the admin screens.`
    : `The platform does not allow the assistant to "${tool.title}" for you.`;
}

/** Authorize one tool call against the fresh policy snapshot. No side effects. */
export function authorizeToolForPolicy(policy: ActorPolicy, toolName: string): ToolAuthorization {
  const tool = toolByName(toolName);
  if (!tool) {
    return { ok: false, code: "UNKNOWN_TOOL", reason: unknownActionReason(toolName, policy.actorRole) };
  }
  if (!tool.roles.includes(policy.actorRole)) {
    return { ok: false, code: "ROLE_NOT_ALLOWED", reason: `"${tool.title}" is not available to your account.`, tool };
  }
  if (!policy.enabledToolNames.includes(tool.name)) {
    return { ok: false, code: "TOOL_DISABLED", reason: switchedOffReason(tool, policy.actorRole), tool };
  }
  if (policy.actorRole === "AGENT" && !policy.licenseActive) {
    return {
      ok: false,
      code: "LICENSE_REQUIRED",
      reason: "LPEPH verification required — verify your registration in Agent Profile before using the agent assistant.",
      tool,
    };
  }
  const item = catalogItem(tool.catalogId);
  const decision: MatrixDecision = item?.danger ? "FORBIDDEN" : policy.matrix[tool.catalogId] ?? DEFAULT_MATRIX[tool.catalogId] ?? "FORBIDDEN";
  const label = item ? `${item.id} ${item.label}` : tool.title;
  if (decision === "FORBIDDEN") {
    return {
      ok: false,
      code: "FORBIDDEN",
      reason: forbiddenReason(tool, policy.actorRole, item),
      tool,
      item,
      danger: Boolean(item?.danger),
      label,
    };
  }
  return { ok: true, policy, tool, item, decision, label, effect: tool.effect };
}

/** Re-check a stored AI_ACTION against current policy, assistant, role, catalog and canonical args hash. */
export function authorizeStoredTool(policy: ActorPolicy, payload: StoredActionLike, plainArgs: ToolArgs): ToolAuthorization {
  const intended = actionAssistant(payload);
  if (policy.assistant !== intended) {
    return { ok: false, code: "INVALID_AUTHORIZATION", reason: "This change belongs to another assistant." };
  }
  const storedRole = payload.role ?? "ADMIN";
  if (storedRole !== policy.actorRole) {
    return { ok: false, code: "INVALID_AUTHORIZATION", reason: "Your account role no longer matches this request. Ask the assistant to prepare it again." };
  }
  const auth = authorizeToolForPolicy(policy, payload.tool);
  if (!auth.ok) return auth;
  if (payload.catalogId && payload.catalogId !== auth.tool.catalogId) {
    return { ok: false, code: "INVALID_AUTHORIZATION", reason: "The stored request no longer matches this tool. Ask the assistant to prepare it again." };
  }
  if (payload.argsHash) {
    const actual = actionArgsHash(payload.tool, plainArgs);
    if (actual !== payload.argsHash) {
      return { ok: false, code: "ARGS_TAMPERED", reason: "The stored request changed after it was prepared. Nothing was executed." };
    }
  }
  return auth;
}
