/**
 * Chat engine — the conversation loop for the AI assistant dock.
 *
 * Protocol: the model receives the system prompt with the tool catalog (only
 * tools its role may reach) and replies either with plain text or a single
 * JSON tool call: {"tool": "name", "args": {...}}. The server parses it, runs
 * it through the permission gate, feeds the result back and continues — up to
 * MAX_TOOL_ITERATIONS per user message. Final answer text plus every tool
 * execution record are stored on the assistant message (meta.tools) so the UI
 * can render structured cards, with raw payloads preserved for transparency.
 */
import { runAiCompletion } from "@/lib/ai/runtime";
import { toolsForRole, toolByName } from "@/lib/ai/tools/catalog";
import { runToolViaGate, type GateDecision } from "@/lib/ai/tools/gate";
import type { ActorRole, ToolArgs } from "@/lib/ai/tools/executors";

export type ChatLanguage = "en" | "zh" | "ms";

export const MAX_TOOL_ITERATIONS = 4;

export type ChatToolRecord = {
  tool: string;
  title: string;
  catalogId?: string;
  input?: ToolArgs;
  output?: unknown;
  table?: { columns: string[]; rows: (string | number)[][] };
  images?: { url: string; alt: string }[];
  link?: string;
  error?: string;
  forbidden?: boolean;
  pending?: boolean;
  approvalId?: string;
  rejected?: boolean;
  approved?: boolean;
};

export type ChatTurnResult = {
  text: string;
  tools: ChatToolRecord[];
  costUsd: number;
  promptTokens: number;
  completionTokens: number;
  model: string;
};

const LANGUAGE_DIRECTIVE: Record<ChatLanguage, string> = {
  en: "Reply in English.",
  zh: "用中文（简体）回复。专有名词（如品牌、地区名）可保留英文。",
  ms: "Balas dalam Bahasa Melayu. Istilah teknikal boleh dikekalkan dalam bahasa Inggeris.",
};

const ROLE_INTRO: Record<ActorRole, string> = {
  ADMIN: "The user is a PLATFORM ADMINISTRATOR with full access: platform data, users, AI configuration, automation, approvals, credits and payments.",
  AGENT: "The user is a PROPERTY AGENT (no admin access): they analyse their own listings, leads, enquiries and viewings, generate reports and retrieve market insights. Admin-only and other agents' data is out of reach.",
  USER: "The user is a MEMBER of the public (no admin/agent access): they search and discover property listings, compare options and manage their saved items. Do not attempt admin or agent operations.",
};

function buildSystemPrompt(role: ActorRole, language: ChatLanguage, creditsLine: string): string {
  const tools = toolsForRole(role);
  const toolDocs = tools
    .map((t) => `- ${t.name} (${t.title}): ${t.description}\n  args: ${t.argsHint}`)
    .join("\n");

  return [
    `You are the RumahIQ AI Assistant — the built-in copilot of RumahIQ, a Malaysian second-hand (subsale) property platform.`,
    ROLE_INTRO[role],
    creditsLine,
    ``,
    `# Tool-calling protocol (STRICT)`,
    `To perform any action, output ONLY a single JSON object (no prose, no code fences):`,
    `{"tool": "<tool_name>", "args": { ... }}`,
    `The server will execute it according to the platform's permission policy and return the result as a TOOL_RESULT message, then you continue.`,
    `Use tools whenever the user asks for real data or real changes — never invent listings, statistics, users or rates.`,
    `When you have enough information, reply with plain text for the user (markdown allowed: short paragraphs, bullet lists, tables). Keep answers concise and practical.`,
    `If a TOOL_RESULT contains an error or refusal, explain it honestly and suggest the human-side path (e.g. which admin page to use).`,
    `Never output raw JSON to the user in your final answer; present data as readable text, tables or bullets.`,
    ``,
    `# Available tools`,
    toolDocs || "(none)",
    ``,
    `# Language`,
    LANGUAGE_DIRECTIVE[language],
    ``,
    `# Money & formatting`,
    `Prices are in Malaysian Ringgit (RM). Present figures with thousand separators.`,
  ].join("\n");
}

function parseToolCall(raw: string): { tool: string; args: ToolArgs } | null {
  const trimmed = raw.trim();
  // direct JSON?
  const candidate = trimmed.startsWith("{") ? trimmed : extractJsonObject(trimmed);
  if (!candidate) return null;
  try {
    const parsed = safeJson(candidate) as { tool?: unknown; args?: unknown } | null;
    if (!parsed) return null;
    if (typeof parsed.tool === "string") {
      return { tool: parsed.tool, args: (typeof parsed.args === "object" && parsed.args !== null ? parsed.args : {}) as ToolArgs };
    }
    return null;
  } catch {
    return null;
  }
}

/** JSON.parse with tolerant cleanups (trailing commas, smart quotes). */
function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const cleaned = text
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'");
    try {
      return JSON.parse(cleaned);
    } catch {
      return null;
    }
  }
}

function extractJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

export type ChatMessageInput = { role: "USER" | "ASSISTANT"; content: string; meta?: string | null };

export type RunChatTurnInput = {
  role: ActorRole;
  language: ChatLanguage;
  history: ChatMessageInput[]; // prior messages (already loaded)
  userMessage: string;
  userId: string;
  userName: string;
  sessionId: string;
  creditsLine: string;
};

export async function runChatTurn(input: RunChatTurnInput): Promise<ChatTurnResult> {
  const system = buildSystemPrompt(input.role, input.language, input.creditsLine);
  const messages: { role: "user" | "assistant"; content: string }[] = [];

  // compress history into the wire format (skip assistant meta, keep text)
  for (const m of input.history.slice(-14)) {
    if (!m.content.trim()) continue;
    messages.push({ role: m.role === "USER" ? "user" : "assistant", content: m.content.slice(0, 4000) });
  }
  messages.push({ role: "user", content: input.userMessage });

  const tools: ChatToolRecord[] = [];
  let costUsd = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let model = "";

  for (let i = 0; i <= MAX_TOOL_ITERATIONS; i++) {
    const result = await runAiCompletion({
      system,
      prompt: input.userMessage,
      messages,
      operation: "chat:dock",
      temperature: 0.4,
    });
    costUsd += result.costUsd ?? 0;
    promptTokens += result.usage.promptTokens;
    completionTokens += result.usage.completionTokens;
    model = result.model;

    const call = parseToolCall(result.text);
    if (!call || !toolByName(call.tool)) {
      // final answer (strip accidental code fences around plain text)
      const text = stripFence(result.text);
      // safety net: never surface raw tool-call JSON as the user-facing answer
      if (looksLikeToolCallJson(text)) {
        return { text: "I am still working on that request — let me put that in plain terms for you. Could you rephrase or ask me to continue?", tools, costUsd, promptTokens, completionTokens, model };
      }
      return { text, tools, costUsd, promptTokens, completionTokens, model };
    }

    // run through the gate
    const decision: GateDecision = await runToolViaGate({
      toolName: call.tool,
      args: call.args,
      ctx: { userId: input.userId, userName: input.userName, role: input.role },
      sessionId: input.sessionId,
    });

    const def = toolByName(call.tool)!;
    const record: ChatToolRecord = { tool: call.tool, title: def.title, catalogId: def.catalogId, input: call.args };

    if (decision.outcome === "EXECUTED") {
      record.output = decision.result.data ?? decision.result.summary;
      record.table = decision.result.table;
      record.images = decision.result.images;
      record.link = decision.result.link;
      tools.push(record);
      messages.push({ role: "assistant", content: result.text.slice(0, 500) });
      messages.push({ role: "user", content: `TOOL_RESULT for ${call.tool}: ${decision.result.summary}${decision.result.table ? ` (table data available to the UI)` : ""}` });
      continue;
    }
    if (decision.outcome === "PENDING_APPROVAL") {
      record.pending = true;
      record.approvalId = decision.approvalId;
      tools.push(record);
      return { text: decision.message, tools, costUsd, promptTokens, completionTokens, model };
    }
    if (decision.outcome === "FORBIDDEN") {
      record.forbidden = true;
      record.error = decision.reason;
      tools.push(record);
      messages.push({ role: "assistant", content: result.text.slice(0, 500) });
      messages.push({ role: "user", content: `TOOL_RESULT for ${call.tool}: REFUSED — ${decision.reason}` });
      // let the model explain the refusal in its next reply
      continue;
    }
    // ERROR
    record.error = decision.reason;
    tools.push(record);
    messages.push({ role: "assistant", content: result.text.slice(0, 500) });
    messages.push({ role: "user", content: `TOOL_RESULT for ${call.tool}: ERROR — ${decision.reason}` });
    continue;
  }

  // iteration budget exhausted — force a textual wrap-up
  messages.push({ role: "user", content: "Tool iteration limit reached. Summarise what you have and what the user should do next, in plain text." });
  const result = await runAiCompletion({ system, prompt: input.userMessage, messages, operation: "chat:dock:wrap", temperature: 0.4 });
  costUsd += result.costUsd ?? 0;
  promptTokens += result.usage.promptTokens;
  completionTokens += result.usage.completionTokens;
  return { text: stripFence(result.text), tools, costUsd, promptTokens, completionTokens, model };
}

function stripFence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    const withoutFence = trimmed.replace(/^```[a-z]*\n?/, "").replace(/```\s*$/, "").trim();
    if (withoutFence) return withoutFence;
  }
  return trimmed;
}

/** Heuristic: the model tried to call a tool but the JSON was unparseable. */
function looksLikeToolCallJson(text: string): boolean {
  const t = text.trim();
  return t.startsWith("{") && t.length < 2000 && /"tool"\s*:/.test(t);
}
