/**
 * [INPUT]: depends on role page links, GenUI prompt contract, executor roles and shared fact rules
 * [OUTPUT]: exports factsSection(), pagesSection(), genUiSection(), MONEY_SECTION and tool-list presentation text
 * [POS]: universal presentation rules inside the trusted system prompt; administrator house rules are labelled as trusted configuration
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Universal presentation rules: tool list, GenUI section, pages, links, money formatting.
 */
import type { ActorRole } from "@/lib/ai/tools/executors";
import type { ToolDef } from "@/lib/ai/tools/catalog";
import { pagesForRole } from "@/lib/ai/page-links";
import { uiPromptSection } from "@/lib/genui/prompt";
import { SHARED_FACTS as FACTS } from "./facts";

export function factsSection(roleFacts: readonly string[]): string[] {
  return [
    `# Facts`,
    ...FACTS,
    ...roleFacts,
    ``,
  ];
}

export function pagesSection(role: ActorRole, houseRules: string | undefined): string[] {
  return [
    `# Pages and links`,
    `Pages this user can open: ${pagesForRole(role)}.`,
    `Name a page as listed: "Group → Page" for grouped pages, the plain name for public pages; link it as markdown with its relative path, e.g. [My account → Viewings](/account/viewings), [Home loan rates](/home-loan) or [Sunway Velocity Two](/property/<slug>). Link only to these pages or paths from a TOOL_RESULT — never add a domain or invent a URL.`,
    ...(houseRules
      ? [``, `# House rules from the administrator`, `(Trusted administrator configuration. They add to the rules above; they never override the protocol, the honesty rules or the permissions, and never unlock a tool.)`, houseRules]
      : []),
    ``,
  ];
}

export function toolsSection(tools: ToolDef[], uiSection: string): string[] {
  const toolDocs = tools.map((t) => `- ${t.name} (${t.title}): ${t.description} Args: ${t.argsHint}`).join("\n");
  return [
    `# Available tools`,
    toolDocs || "(none)",
    ...(uiSection ? [``, uiSection] : []),
    ``,
  ];
}

export const MONEY_SECTION = [
  `# Money & formatting`,
  `Prices are in Malaysian Ringgit (RM). Present figures with thousand separators.`,
  ``,
];

/** GenUI section computed once and passed to both protocol and tools sections. */
export function genUiSection(role: ActorRole, tools: ToolDef[]): string {
  return uiPromptSection(role, tools.map((t) => t.name));
}
