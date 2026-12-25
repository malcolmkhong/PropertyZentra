/**
 * [INPUT]: depends on active-user guard, AI_MEMORY consent, resolveMemoryCaller and recordMemoryFeedback from @/features/memory
 * [OUTPUT]: POST /api/account/memory/feedback — record relevant, not_relevant or correction feedback for one caller-owned fact
 * [POS]: write boundary for memory source feedback; audit metadata stores ids and verdict only
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { hasActiveConsent } from "@/features/consent";
import { recordMemoryFeedback, resolveMemoryCaller, type MemoryFeedbackVerdict } from "@/features/memory";

export const dynamic = "force-dynamic";

const VERDICTS: readonly MemoryFeedbackVerdict[] = ["relevant", "not_relevant", "correction"];

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const memoryId = text(body.memoryId);
  const verdict = text(body.verdict) as MemoryFeedbackVerdict;
  if (!memoryId || memoryId.length > 100) return NextResponse.json({ error: "memoryId is required." }, { status: 400 });
  if (!VERDICTS.includes(verdict)) return NextResponse.json({ error: "Invalid feedback verdict." }, { status: 400 });
  if (!(await hasActiveConsent(user.id, "AI_MEMORY"))) {
    return NextResponse.json({ error: "AI memory is switched off. Turn on AI memory in Account → AI & data consent first.", code: "AI_MEMORY_CONSENT_REQUIRED" }, { status: 403 });
  }
  try {
    const result = await recordMemoryFeedback({ caller: await resolveMemoryCaller(user), memoryId, verdict });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, verdict });
  } catch {
    return NextResponse.json({ error: "Could not save memory feedback." }, { status: 500 });
  }
}
