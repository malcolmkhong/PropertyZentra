/**
 * [INPUT]: depends on scope types, retrieval and consolidation services from @/features/memory
 * [OUTPUT]: exports resolveChatMemoryScope(), resolveChatMemoryScopes(), factsToPromptLines(), loadChatMemoryForPrompt(), chatReplyMemoryMeta() and consolidateChatTurnMemory()
 * [POS]: bridge between chat preparation/post-turn and src/features/memory; agent chats read private plus same-agency scopes, facts become fenced data, reply chip metadata carries ids/layer/source only, and extraction runs after the response
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { AssistantKey } from "@/lib/ai/assistants/types";
import type { ChatMemoryConsolidationResult, MemoryScope, RetrievedMemory } from "@/features/memory";
import {
  AGENCY_WORK,
  AGENT_WORK,
  ADMIN_PERSONAL,
  INVESTOR_PORTFOLIO,
  MEMBER_HOME_SEARCH,
  VISITOR_CHAT,
  consolidateChatTurn,
  retrieveMemory,
} from "@/features/memory";

export type ChatMemoryCaller = {
  id: string;
  role: string;
  agencyId?: string | null;
  agency?: string | null;
};

export type ChatMemoryScopes = {
  /** scope used for post-turn consolidation */
  write: MemoryScope;
  /** scopes read for this assistant; agent chats include private then agency-shared memory */
  read: MemoryScope[];
};

function callerAgency(account: ChatMemoryCaller): string {
  return (account.agencyId ?? account.agency ?? "").trim();
}

/** Resolve the assistant's write scope and ordered read scopes from server-side account data only. */
export function resolveChatMemoryScopes(input: {
  assistant: AssistantKey;
  account: ChatMemoryCaller;
  sessionId: string;
}): ChatMemoryScopes | null {
  const { assistant, account, sessionId } = input;
  if (assistant === "AGENT") {
    const write: MemoryScope = { scopeType: "AGENT", scopeId: account.id, assistant: "AGENT", namespace: AGENT_WORK, accessLevel: "private" };
    const agency = callerAgency(account);
    const read: MemoryScope[] = [write];
    if (agency) read.push({ scopeType: "AGENCY", scopeId: agency, assistant: "AGENT", namespace: AGENCY_WORK, accessLevel: "agency" });
    return { write, read };
  }
  if (assistant === "ADMIN") {
    const write: MemoryScope = { scopeType: "ADMIN_PERSONAL", scopeId: account.id, assistant: "ADMIN", namespace: ADMIN_PERSONAL, accessLevel: "admin" };
    return { write, read: [write] };
  }
  if (account.role === "INVESTOR") {
    const write: MemoryScope = { scopeType: "INVESTOR", scopeId: account.id, assistant: "MEMBER", namespace: INVESTOR_PORTFOLIO, accessLevel: "private" };
    return { write, read: [write] };
  }
  if (account.role === "USER" || account.role === "AGENT" || account.role === "ADMIN") {
    const write: MemoryScope = { scopeType: "MEMBER", scopeId: account.id, assistant: "MEMBER", namespace: MEMBER_HOME_SEARCH, accessLevel: "private" };
    return { write, read: [write] };
  }
  const write: MemoryScope = { scopeType: "VISITOR", scopeId: sessionId, assistant: "VISITOR", namespace: VISITOR_CHAT, accessLevel: "private" };
  return { write, read: [write] };
}

/** Resolve one isolated write scope from server-side account data only. Client never sends scope. */
export function resolveChatMemoryScope(input: {
  assistant: AssistantKey;
  account: ChatMemoryCaller;
  sessionId: string;
}): MemoryScope | null {
  return resolveChatMemoryScopes(input)?.write ?? null;
}

/**
 * User-provided memory facts as plain data lines. The chat engine fences these inside an
 * UNTRUSTED_DATA block in the user turn; no heading or instruction-like text is added here.
 */
export function factsToPromptLines(facts: { key: string; value: string }[]): string[] {
  return facts
    .map((fact) => {
      try {
        const parsed = JSON.parse(fact.value);
        return `- ${fact.key}: ${typeof parsed === "string" ? parsed : JSON.stringify(parsed)}`;
      } catch {
        return `- ${fact.key}: ${fact.value}`;
      }
    })
    .filter((line) => line.length > 4);
}

/** Retrieve query-aware prompt lines and the facts whose usage counters bump after the reply. */
export async function loadChatMemoryForPrompt(
  scopeOrScopes: MemoryScope | readonly MemoryScope[] | null,
  hasConsent: boolean,
  query = "",
): Promise<{ lines: string[]; usage?: { items: RetrievedMemory[]; totalTokens: number } }> {
  if (!scopeOrScopes || !hasConsent) return { lines: [] };
  const scopes = Array.isArray(scopeOrScopes) ? scopeOrScopes : [scopeOrScopes as MemoryScope];
  if (scopes.length === 0) return { lines: [] };
  try {
    const result = await retrieveMemory({ scopes, query });
    return result.items.length > 0
      ? { lines: result.lines, usage: { items: result.items, totalTokens: result.totalTokens } }
      : { lines: [] };
  } catch {
    return { lines: [] };
  }
}

export type ChatMemorySource = "private" | "agency" | "admin";

/** Safe client metadata for the reply's memory chip: ids, layer and source only. */
export type ChatMemoryMeta = {
  used: { id: string; layer: "core" | "relevant"; source: ChatMemorySource }[];
  totalTokens?: number;
  summaryUsed?: boolean;
};

function chatMemorySource(scopeType: string): ChatMemorySource {
  if (scopeType === "AGENCY") return "agency";
  if (scopeType === "ADMIN_PERSONAL") return "admin";
  return "private";
}

export function chatReplyMemoryMeta(
  memoryUsage: { items: RetrievedMemory[]; totalTokens: number } | undefined,
  summaryText: string | undefined,
): ChatMemoryMeta | null {
  const items = memoryUsage?.items ?? [];
  if (items.length === 0 && !summaryText) return null;
  return {
    used: items.map((item) => ({
      id: item.fact.id,
      layer: item.layer,
      source: chatMemorySource(String(item.scope.scopeType)),
    })),
    ...(memoryUsage ? { totalTokens: memoryUsage.totalTokens } : {}),
    ...(summaryText ? { summaryUsed: true } : {}),
  };
}

/** Post-response consolidation bridge: resolve the server write scope and process only the completed turn text. */
export async function consolidateChatTurnMemory(input: {
  assistant: AssistantKey;
  account: ChatMemoryCaller;
  sessionId: string;
  userMessageId: string;
  assistantMessageId: string;
}): Promise<ChatMemoryConsolidationResult | null> {
  const scope = resolveChatMemoryScope({ assistant: input.assistant, account: input.account, sessionId: input.sessionId });
  if (!scope) return null;
  return consolidateChatTurn({
    scope,
    accountId: input.account.id,
    assistant: input.assistant,
    sessionId: input.sessionId,
    userMessageId: input.userMessageId,
    assistantMessageId: input.assistantMessageId,
  });
}
