/**
 * Which assistant a chat request is for, and whether the signed-in account may use it (DESIGN B3,
 * F4, owner decision 2) — shared by every /api/ai/chat route:
 *
 *   assistant = body/query `assistant` ("member" / "MEMBER")
 *            ?? assistantForPath(`path`)            (the page the dock is on)
 *            ?? the account's home assistant        (admins → Console, approved agents → Agent, others → PropertyZentra)
 *
 * The server never trusts the dock: Console only for admins, Agent only for APPROVED agents,
 * PropertyZentra for any active account; a switched-off assistant answers 403 (reads of its history stay
 * possible so a user can still clear it).
 */
import { assistantAccess, assistantForPath, homeAssistantFor, type AssistantAccessDenial } from "@/lib/ai/assistants/routing";
import { readAssistantProfile } from "@/lib/ai/assistants/store";
import { parseAssistantKey, type ActorRole, type AssistantKey, type AssistantProfile, type AssistantUser } from "@/lib/ai/assistants/types";

/** The signed-in account as the chat routes get it from requireActiveUser. */
export type ChatAccount = { id: string; name: string; email: string; role: string; status?: string | null; agentStatus?: string | null; agency?: string | null; agencyId?: string | null; agencySharingEnabled?: boolean };

export type ChatAssistantRequest = { assistant?: unknown; path?: unknown };

/** `?assistant=` / `?path=` of a GET or DELETE request. */
export function assistantRequestOf(params: URLSearchParams): ChatAssistantRequest {
  return { assistant: params.get("assistant"), path: params.get("path") };
}

export type ChatAssistantResolution =
  | { ok: true; key: AssistantKey; profile: AssistantProfile }
  | { ok: false; status: 400 | 403; body: { error: string; code: string } };

const DENIAL_TEXT: Record<AssistantAccessDenial, string> = {
  suspended: "This account has been suspended.",
  not_admin: "The Console Assistant is for administrators only.",
  not_approved_agent: "The Agent Assistant is for approved agents only.",
};

export function actorRoleOf(role: string): ActorRole {
  return role === "ADMIN" || role === "AGENT" ? role : "USER";
}

export function assistantUserOf(account: ChatAccount): AssistantUser {
  return { role: actorRoleOf(account.role), agentStatus: account.agentStatus ?? null, status: account.status ?? null };
}

/** The assistant a request names (or its page implies, or the account's own); { invalid } for an unknown name. */
export function requestedAssistant(account: ChatAccount, request: ChatAssistantRequest): AssistantKey | { invalid: string } {
  const user = assistantUserOf(account);
  if (request.assistant !== undefined && request.assistant !== null && request.assistant !== "") {
    return parseAssistantKey(request.assistant) ?? { invalid: String(request.assistant).slice(0, 40) };
  }
  if (typeof request.path === "string" && request.path.startsWith("/")) {
    const fromPage = assistantForPath(request.path, user);
    if (fromPage) return fromPage;
  }
  return homeAssistantFor(user);
}

/**
 * The assistant of a request with its profile, after the eligibility check. `requireEnabled:
 * false` lets history reads / clearing through while the assistant is switched off.
 */
export async function resolveChatAssistant(account: ChatAccount, request: ChatAssistantRequest, options: { requireEnabled?: boolean } = {}): Promise<ChatAssistantResolution> {
  const key = requestedAssistant(account, request);
  if (typeof key !== "string") {
    return { ok: false, status: 400, body: { error: `Unknown assistant "${key.invalid}" — use admin, agent or member`, code: "ASSISTANT_UNKNOWN" } };
  }
  const denial = assistantAccess(assistantUserOf(account), key);
  if (denial) return { ok: false, status: 403, body: { error: DENIAL_TEXT[denial], code: "ASSISTANT_NOT_ALLOWED" } };
  const profile = await readAssistantProfile(key);
  if (!profile.enabled && options.requireEnabled !== false) {
    return { ok: false, status: 403, body: { error: `The ${profile.name} is switched off.`, code: "ASSISTANT_OFF" } };
  }
  return { ok: true, key, profile };
}
