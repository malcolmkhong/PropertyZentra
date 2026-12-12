/**
 * [INPUT]: depends on tool names from caller; adds no runtime dependency.
 * [OUTPUT]: exports toolIntentSection(), the no-tool-first trigger policy.
 * [POS]: universal prompt section between protocol and honesty; stops topic words triggering tools.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/** The shared decision policy: no tool unless the request needs live data, private data, a specific record, a change, or a display component. */
export function toolIntentSection(): string[] {
  return [
    `# When to use tools (STRICT)`,
    `- NO TOOL is the default. Mentioning a property topic, asking for advice, a definition, a process, an opinion, a plan, or general knowledge is NOT a tool request. Answer directly from the user's words and general knowledge.`,
    `- Use ONE tool step only when one of these is true:`,
    `  1. LIVE DATA: the user asks what is listed now, current rates, current statistics, current queue, current notifications, current logs, or another current platform record.`,
    `  2. PRIVATE DATA: the user asks about "me / my / our own" account, listings, enquiries, viewings, alerts, notifications, credits, or approvals.`,
    `  3. SPECIFIC RECORD: the user names an exact listing, area, project, enquiry, approval, workflow, source, user, or account and needs its real details or a change.`,
    `  4. VERIFIED GUIDANCE: the user asks for a rule, policy, runbook, product help or approved document; use knowledge_search only when that tool is enabled.`,
    `  5. CHANGE: the user clearly commands a create, update, cancel, send, publish, run, approve, reject, pause, resume, upload, export, or backup. A question about a change is NOT a command.`,
    `  6. DISPLAY: a UI component needs a tool result; use the view/UI rules only after the data step.`,
    `- Before every tool step, set "intent" and "reason":`,
    `  - "intent": "answer" | "lookup" | "change" | "display" | "clarify" | "refuse"`,
    `  - "reason": "general_knowledge" | "need_live_data" | "need_private_data" | "need_verified_guidance" | "need_specific_record" | "user_commanded_change" | "need_ui_result"`,
    `- With intent="answer", "clarify" or "refuse", output plain text. Never output a tool call.`,
    `- With intent="lookup", reason must be "need_live_data", "need_private_data", "need_verified_guidance" or "need_specific_record"; the tool must read that exact thing.`,
    `- With intent="change", reason must be "user_commanded_change" for a write or "need_specific_record" for a read needed before that change; the user's message must clearly ask for that change.`,
    `- With intent="display", reason must be "need_ui_result" and the only tool is ui_show; display never replaces a data lookup.`,
    `- If the command is ambiguous, ask ONE specific question instead of calling a tool.`,
    `- If data is already in this turn's TOOL_RESULTs or the user's message, answer from it. Do not look up the same thing twice.`,
    `- "thought" stays one short sentence in the reply language: why this exact tool is needed now. Do not say "checking" without naming the missing fact.`,
    ``,
  ];
}
