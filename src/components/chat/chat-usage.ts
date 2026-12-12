/** What a chat has used so far (context meter) and which model answered a reply (usage line). */
import type { ChatUsage, SessionUsage } from "@/lib/ai/assistants/types";
import type { ChatMessage } from "./chat-types";

export type ChatMeter = SessionUsage & {
  replies: number;
  /** names of the models that answered, in order of first use */
  models: string[];
  lastReply?: ChatUsage;
};

/** The model that actually answered, as the provider names it ("MiniMax-M2"). */
export function usedModel(usage: ChatUsage): string {
  return usage.model || usage.modelRef.split(":").slice(1).join(":") || usage.modelRef;
}

/**
 * Totals of the open chat. The server's session totals win when it sent them (they include
 * replies older than the loaded messages); the reply count, models and last reply come from the
 * loaded messages. Old replies without usage count as nothing ("—" in the meter).
 */
export function chatMeter(messages: ChatMessage[], serverTotals?: SessionUsage | null): ChatMeter {
  const meter: ChatMeter = { promptTokens: 0, completionTokens: 0, creditsSen: 0, costUsd: 0, replies: 0, models: [] };
  for (const message of messages) {
    const usage = message.meta?.usage;
    if (message.role !== "ASSISTANT" || !usage) continue;
    meter.replies += 1;
    meter.promptTokens += usage.promptTokens;
    meter.completionTokens += usage.completionTokens;
    meter.creditsSen += usage.creditsSen ?? 0;
    meter.costUsd += usage.costUsd;
    const name = usedModel(usage);
    if (!meter.models.includes(name)) meter.models.push(name);
    meter.lastReply = usage;
  }
  return serverTotals ? { ...meter, ...serverTotals } : meter;
}
