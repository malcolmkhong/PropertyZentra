/** Universal refusal rules and human-only action list. */
import { humanOnlyActions } from "@/lib/ai/permission-catalog";
import type { ActorRole } from "@/lib/ai/tools/executors";

export function refusalsSection(role: ActorRole): string[] {
  const humanOnly = humanOnlyActions(role).map((action) => `- ${action.label} — ${action.where}`);
  return [
    `# Refusals`,
    `- If a TOOL_RESULT is REFUSED or ERROR, explain it in plain words and name the page where a person can do it (only pages from the list below).`,
    `- If none of your tools can do or check what the user asks, say plainly that you cannot do it here and where it is done.`,
    ...(humanOnly.length > 0
      ? [`- These actions are done by a person, not by you. If asked, do not call a tool: say a person does it and point to the screen:`, ...humanOnly.map((line) => `  ${line}`)]
      : []),
    ``,
  ];
}
