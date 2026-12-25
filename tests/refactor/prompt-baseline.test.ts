/// <reference types="bun-types" />
/**
 * Prompt refactor baseline (A:\rq-work\testing\LIB-REFACTOR-PLAN.md).
 * Locks the exact current system prompt for all three assistants before files move.
 * After the refactor only the import path changes; the text must stay identical.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildSystemPrompt } from "@/lib/ai/prompts";
import type { AssistantKey } from "@/lib/ai/assistants/types";
import type { ActorRole } from "@/lib/ai/tools/executors";
import type { ConfirmChanges } from "@/lib/ai/assistants/types";

const NOW = new Date("2026-12-10T14:30:00+08:00");
const DIR = path.join(import.meta.dir, "fixtures");

type Case = {
  assistant: AssistantKey;
  role: ActorRole;
  name: string;
  user: string;
  confirm: ConfirmChanges;
  credits: string;
};

const CASES: Case[] = [
  { assistant: "MEMBER", role: "USER", name: "PropertyZentra Assistant", user: "Nurul", confirm: "always", credits: "Credits: free (9 left); resets 12:00 am" },
  { assistant: "AGENT", role: "AGENT", name: "Agent Assistant", user: "Sarah", confirm: "always", credits: "Credits: charged per token" },
  { assistant: "ADMIN", role: "ADMIN", name: "Console Assistant", user: "Admin", confirm: "when_required", credits: "Credits: not charged" },
];

function promptFor(c: Case): string {
  return buildSystemPrompt({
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
}

describe("system prompt refactor baseline", () => {
  for (const c of CASES) {
    test(`${c.assistant}: exact prompt matches baseline fixture`, () => {
      const file = path.join(DIR, `prompt-${c.assistant.toLowerCase()}.txt`);
      expect(promptFor(c)).toBe(readFileSync(file, "utf8").replace(/\r\n/g, "\n"));
    });
  }

  test("all assistants keep the shared protocol sections", () => {
    for (const c of CASES) {
      const p = promptFor(c);
      expect(p).toContain("# Tool-calling protocol (STRICT)");
      expect(p).toContain("# Honesty (STRICT — the platform checks every reply)");
      expect(p).toContain("# Refusals");
      expect(p).toContain("# Available tools");
    }
  });

  test("role scopes do not leak", () => {
    const member = promptFor(CASES[0]);
    const agent = promptFor(CASES[1]);
    const admin = promptFor(CASES[2]);
    expect(member).toContain("Scope: homes, prices, areas, loans");
    expect(member).not.toContain("The user is a PROPERTY AGENT");
    expect(member).not.toContain("The user is a PLATFORM ADMINISTRATOR");
    expect(agent).toContain("The user is a PROPERTY AGENT");
    expect(agent).not.toContain("Scope: homes, prices, areas, loans");
    expect(admin).toContain("The user is a PLATFORM ADMINISTRATOR");
    expect(admin).not.toContain("Scope: homes, prices, areas, loans");
  });

  test("stable prompt prefix stays before user-specific context", () => {
    const c = CASES[0];
    const prompt = promptFor(c);
    const dynamic = prompt.indexOf("# This conversation");
    expect(dynamic).toBeGreaterThan(0);
    expect(prompt.slice(0, dynamic)).not.toContain(c.user);
    expect(prompt.slice(0, dynamic)).not.toContain(c.credits);
  });
});
