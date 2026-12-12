/**
 * [INPUT]: depends on ToolDef[] enabled for the assistant and the GenUI section text.
 * [OUTPUT]: exports toolListSection(), a grouped tool prompt instead of one flat list.
 * [POS]: universal prompt section after pages/house rules; groups tools by domain and adds "do not use" lines.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { ToolDef } from "@/lib/ai/tools/catalog";

type Group = {
  title: string;
  match: (name: string) => boolean;
  doNotUse: string;
};

const GROUPS: Group[] = [
  {
    title: "Property, areas and market data",
    match: (name) => /^(property_|area_|areas_|project_|saved_properties_list|my_listings|transactions_|market_stats_)/.test(name),
    doNotUse: "Do not use for definitions, advice, opinions, general market talk, or a place the user only mentions in passing.",
  },
  {
    title: "Home loans and credits",
    match: (name) => /^(bank_rates_|banking_|credits_|daily_bonus_)/.test(name),
    doNotUse: "Do not use for general loan education or when the user only asks what loan means.",
  },
  {
    title: "Enquiries, viewings, calendar and availability",
    match: (name) => /^(enquir|appointment|viewing|availability_|calendar_)/.test(name),
    doNotUse: "Do not use for 'how do I request a viewing?' unless the user asks to see, change or create their own record.",
  },
  {
    title: "Alerts and notifications",
    match: (name) => /^(alerts_|alert_|notifications_)/.test(name),
    doNotUse: "Do not use for advice about setting alerts; use only for the signed-in account's real alerts or notifications.",
  },
  {
    title: "Users, agents, leads and applications",
    match: (name) => /^(user_|users_|agent_|agents_|lead_|leads_)/.test(name),
    doNotUse: "Do not use for general questions about agents or roles; use only for actual account records and queues.",
  },
  {
    title: "Content, media and research sources",
    match: (name) => /^(blog_|news_|media_|source_|sources_)/.test(name),
    doNotUse: "Do not use for general writing or SEO advice; use only for current content records and admin content actions.",
  },
  {
    title: "Automation, approvals, AI and platform admin",
    match: () => true,
    doNotUse: "Do not use for general explanation. Admin tools change or inspect real platform state only.",
  },
];

/** Tool sections grouped by domain. Each group carries an explicit "do not use" rule. */
export function toolListSection(tools: ToolDef[], uiSection: string): string[] {
  const remaining = [...tools];
  const lines: string[] = [`# Available tools (grouped)`];

  for (const group of GROUPS) {
    const members = remaining.filter((tool) => group.match(tool.name));
    if (members.length === 0) continue;
    for (const tool of members) {
      const index = remaining.indexOf(tool);
      if (index >= 0) remaining.splice(index, 1);
    }
    lines.push(``, `## ${group.title}`, group.doNotUse);
    for (const tool of members) lines.push(`- ${tool.name} (${tool.title}): ${tool.description} Args: ${tool.argsHint}`);
  }

  if (remaining.length > 0) {
    lines.push(``, `## Other tools`, "Do not use for general explanation; use only for the exact platform record or change requested.");
    for (const tool of remaining) lines.push(`- ${tool.name} (${tool.title}): ${tool.description} Args: ${tool.argsHint}`);
  }

  if (!tools.length) lines.push(`(none)`);
  if (uiSection) lines.push(``, uiSection);
  lines.push(``);
  return lines;
}
