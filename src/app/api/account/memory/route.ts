/**
 * [INPUT]: requireActiveUser guard, AI_MEMORY consent, server-derived member scopes, prompt screening, and commitMemory/proposeMemory services
 * [OUTPUT]: POST /api/account/memory — create an active fact or a draft proposal
 * [POS]: write boundary of the account memory UI; consent is checked before write and value is screened before any database write
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { commitMemory, expireMemory, listMemory, proposeMemory } from "@/features/memory";
import { memberMemoryScopes, memberScopeFor } from "@/features/memory/permissions";
import { hasActiveConsent } from "@/features/consent";
import { inspectUntrustedInput } from "@/lib/ai/prompt-safety";
import type { MemoryCategory } from "@/features/memory";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const scopes = memberMemoryScopes(user);
    await Promise.all(scopes.map((scope) => expireMemory(scope)));
    const grouped = await Promise.all(scopes.map((scope) => listMemory(scope, user)));
    return NextResponse.json({ memories: grouped.flat(), scopes: scopes.map((scope) => ({ namespace: scope.namespace, scopeType: scope.scopeType })) });
  } catch {
    return NextResponse.json({ error: "Could not load your memory." }, { status: 500 });
  }
}

const CATEGORIES: MemoryCategory[] = ["fact", "preference", "habit", "style", "temporary"];
const KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9 ._-]{1,79}$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const key = text(body.key);
  const value = text(body.value);
  const namespace = text(body.namespace);
  const category = text(body.category);
  if (!KEY_PATTERN.test(key)) return NextResponse.json({ error: "Key must be 2–80 safe characters." }, { status: 400 });
  if (!value || value.length > 2000) return NextResponse.json({ error: "Value must be 1–2000 characters." }, { status: 400 });
  if (category && !CATEGORIES.includes(category as MemoryCategory)) return NextResponse.json({ error: "Invalid category." }, { status: 400 });
  const scope = memberScopeFor(user, namespace);
  if (!scope) return NextResponse.json({ error: "Memory namespace is not available to this account." }, { status: 403 });
  if (!(await hasActiveConsent(user.id, "AI_MEMORY"))) {
    return NextResponse.json({ error: "AI memory is switched off. Turn on Home search memory in Account → AI & data consent first.", code: "AI_MEMORY_CONSENT_REQUIRED" }, { status: 403 });
  }
  const screened = inspectUntrustedInput("memory", value, 2000, { strict: true });
  if (!screened.ok) return NextResponse.json({ error: screened.reason, code: "MEMORY_REJECTED" }, { status: 400 });
  const safeValue = screened.text;

  try {
    const draft = body.draft === true;
    const memory = draft
      ? await proposeMemory({ scope, key, value: safeValue, category: (category || "fact") as MemoryCategory, confidence: 0.5, actorId: user.id })
      : await commitMemory({ scope, key, value: safeValue, category: (category || "fact") as MemoryCategory, sourceType: "user_explicit", confidence: 0.9, actorId: user.id, reason: "Created from account memory page" });
    return NextResponse.json({ memory }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save memory." }, { status: 400 });
  }
}
