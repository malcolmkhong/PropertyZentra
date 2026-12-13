/// <reference types="bun-types" />
/**
 * Generates the exact current prompt fixtures for tests/refactor/prompt-baseline.test.ts.
 * Run once BEFORE moving prompt files:
 *   bun tests/refactor/generate-prompt-fixtures.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildSystemPrompt } from "@/lib/ai/prompts";
import type { AssistantKey, ConfirmChanges } from "@/lib/ai/assistants/types";
import type { ActorRole } from "@/lib/ai/tools/executors";

const NOW = new Date("2026-12-10T14:30:00+08:00");
const DIR = path.join(import.meta.dir, "fixtures");
const CASES: { assistant: AssistantKey; role: ActorRole; name: string; user: string; confirm: ConfirmChanges; credits: string }[] = [
  { assistant: "MEMBER", role: "USER", name: "PropertyZentra Assistant", user: "Nurul", confirm: "always", credits: "Credits: free (9 left); resets 12:00 am" },
  { assistant: "AGENT", role: "AGENT", name: "Agent Assistant", user: "Sarah", confirm: "always", credits: "Credits: charged per token" },
  { assistant: "ADMIN", role: "ADMIN", name: "Console Assistant", user: "Admin", confirm: "when_required", credits: "Credits: not charged" },
];

mkdirSync(DIR, { recursive: true });
for (const c of CASES) {
  const prompt = buildSystemPrompt({
    assistant: c.assistant,
    assistantName: c.name,
    role: c.role,
    tools: [],
    confirmChanges: c.confirm,
    language: "en",
    userName: c.user,
    creditsLine: c.credits,
    now: NOW,
  });
  const file = path.join(DIR, `prompt-${c.assistant.toLowerCase()}.txt`);
  writeFileSync(file, prompt, "utf8");
  console.log("wrote", path.relative(process.cwd(), file), prompt.length, "chars");
}
