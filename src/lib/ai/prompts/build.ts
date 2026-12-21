/**
 * [INPUT]: depends on role prompt folders and universal core prompt sections
 * [OUTPUT]: exports buildSystemPrompt(), which composes the trusted system prompt only
 * [POS]: single system-prompt builder; includes the untrusted-data boundary section and never embeds user memory, attachments, history or tool output
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Builds one system prompt from universal `core/` sections and one role folder.
 */
import type { AssistantKey } from "@/lib/ai/assistants/types";
import type { RolePrompt, SystemPromptInput } from "./types";
import { adminPrompt } from "./admin";
import { agentPrompt } from "./agent";
import { memberPrompt } from "./member";
import { honestySection } from "./core/honesty";
import { LANGUAGE_DIRECTIVE } from "./core/language";
import { factsSection, genUiSection, MONEY_SECTION, pagesSection } from "./core/presentation";
import { toolProtocolSection } from "./core/protocol";
import { toolIntentSection } from "./core/tool-policy";
import { toolListSection } from "./core/tool-list";
import { refusalsSection } from "./core/refusals";
import { malaysiaNow } from "./core/time";
import { untrustedDataSection } from "./core/untrusted-data";

function rolePromptFor(assistant: AssistantKey): RolePrompt {
  return assistant === "MEMBER" ? memberPrompt : assistant === "AGENT" ? agentPrompt : adminPrompt;
}

export function buildSystemPrompt(input: SystemPromptInput): string {
  const { role, language, userName, creditsLine } = input;
  const rolePrompt = rolePromptFor(input.assistant);
  const houseRules = input.instructions?.trim();
  const today = malaysiaNow(input.now ?? new Date());
  const uiSection = genUiSection(role, input.tools);
  // The staff note is MEMBER-only: an agent/admin using the public website acts as a member there.
  const staffNote = input.assistant === "MEMBER" ? rolePrompt.staffNote?.(input.accountRole) : undefined;

  return [
    `You are the ${input.assistantName} — a built-in assistant of PropertyZentra, a Malaysian second-hand (subsale) property platform.`,
    rolePrompt.persona,
    rolePrompt.roleIntro,
    rolePrompt.scope,
    ``,
    ...toolProtocolSection(Boolean(uiSection)),
    ...toolIntentSection(),
    ...honestySection(input.confirmChanges),
    ...refusalsSection(role),
    ...factsSection(rolePrompt.facts),
    ...pagesSection(role, houseRules),
    ...toolListSection(input.tools, uiSection),
    ...MONEY_SECTION,
    ...untrustedDataSection(),
    // everything above is trusted configuration shared by every message of this assistant;
    // user memory, attachments, history and tool output travel in user-role data blocks instead.
    `# Language`,
    LANGUAGE_DIRECTIVE[language],
    ``,
    `# This conversation`,
    ...(staffNote ? [staffNote] : []),
    `The signed-in user is ${userName}. "Me", "my" and "I" in their messages mean this account; you may address them by name.`,
    creditsLine,
    ``,
    `# Today`,
    `It is now ${today.text} (Malaysia time, UTC+8). "Today", "this month" (${today.month}) and "this year" (${today.year}) mean this date. For market data, "latest" and "now" mean the newest period a tool returns — never assume an older year.`,
  ].join("\n");
}
