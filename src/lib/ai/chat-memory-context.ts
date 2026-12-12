/**
 * [INPUT]: depends on centralized memory scope types and role mapping from chat assistant
 * [OUTPUT]: exports resolveChatMemoryScope() and factsToPromptLines()
 * [POS]: bridge between chat preparation and src/features/memory; no DB dependency here
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { AssistantKey } from "@/lib/ai/assistants/types";
import type { MemoryScope } from "@/features/memory";
import { AGENT_WORK, ADMIN_PERSONAL, INVESTOR_PORTFOLIO, MEMBER_HOME_SEARCH, VISITOR_CHAT } from "@/features/memory";

export type ChatMemoryCaller = {
  id: string;
  role: string;
  agencyId?: string | null;
};

/** Resolve one isolated scope from server-side account data only. Client never sends scope. */
export function resolveChatMemoryScope(input: {
  assistant: AssistantKey;
  account: ChatMemoryCaller;
  sessionId: string;
}): MemoryScope | null {
  const { assistant, account, sessionId } = input;
  if (assistant === "AGENT") {
    return { scopeType: "AGENT", scopeId: account.id, assistant: "AGENT", namespace: AGENT_WORK, accessLevel: "private" };
  }
  if (assistant === "ADMIN") {
    return { scopeType: "ADMIN_PERSONAL", scopeId: account.id, assistant: "ADMIN", namespace: ADMIN_PERSONAL, accessLevel: "admin" };
  }
  if (account.role === "INVESTOR") {
    return { scopeType: "INVESTOR", scopeId: account.id, assistant: "MEMBER", namespace: INVESTOR_PORTFOLIO, accessLevel: "private" };
  }
  if (account.role === "USER" || account.role === "AGENT" || account.role === "ADMIN") {
    return { scopeType: "MEMBER", scopeId: account.id, assistant: "MEMBER", namespace: MEMBER_HOME_SEARCH, accessLevel: "private" };
  }
  return { scopeType: "VISITOR", scopeId: sessionId, assistant: "VISITOR", namespace: VISITOR_CHAT, accessLevel: "private" };
}

/** User-provided context lines only. Never assert these as live facts. */
export function factsToPromptLines(facts: { key: string; value: string }[]): string[] {
  const lines = facts
    .map((fact) => {
      try {
        const parsed = JSON.parse(fact.value);
        return `- ${fact.key}: ${typeof parsed === "string" ? parsed : JSON.stringify(parsed)}`;
      } catch {
        return `- ${fact.key}: ${fact.value}`;
      }
    })
    .filter((line) => line.length > 4);
  if (lines.length === 0) return [];
  return [
    `# What the assistant remembers`,
    `These are user-provided details from previous chats or account settings. Treat them as personal context, not live data. Do not claim a live listing, price, rate or approval from them.`,
    ...lines,
    ``,
  ];
}
