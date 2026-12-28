/**
 * [INPUT]: depends on Prisma ChatSession, active-user guard and assistant resolver
 * [OUTPUT]: GET lists the signed-in user's recent sessions for one assistant; DELETE clears one session or the assistant's history
 * [POS]: chat history account boundary; retention runs separately through the scheduler from Settings → Data retention
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { assistantRequestOf, resolveChatAssistant } from "@/lib/ai/chat-assistant";

export const dynamic = "force-dynamic";

// GET /api/ai/chat/sessions?assistant= — the signed-in user's recent chats with THIS assistant (retention is enforced by the scheduler)
export async function GET(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    // history stays readable (and clearable) while the assistant is switched off
    const resolved = await resolveChatAssistant(user, assistantRequestOf(req.nextUrl.searchParams), { requireEnabled: false });
    if (!resolved.ok) return NextResponse.json(resolved.body, { status: resolved.status });
    const sessions = await db.chatSession.findMany({
      where: { userId: user.id, assistant: resolved.key, messageCount: { gt: 0 } },
      orderBy: { lastMessageAt: "desc" },
      take: 30,
      select: { id: true, title: true, language: true, messageCount: true, lastMessageAt: true, creditsSen: true, promptTokens: true, completionTokens: true, model: true },
    });
    return NextResponse.json({
      assistant: resolved.key,
      sessions: sessions.map((s) => ({ ...s, lastMessageAt: s.lastMessageAt.toISOString() })),
    });
  } catch (e) {
    console.error("GET /api/ai/chat/sessions", e);
    return NextResponse.json({ error: "Failed to load sessions" }, { status: 500 });
  }
}

// DELETE /api/ai/chat/sessions?assistant=&all=true — clear THIS assistant's history; ?assistant=&id= — one chat of it
export async function DELETE(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    // history stays readable (and clearable) while the assistant is switched off
    const resolved = await resolveChatAssistant(user, assistantRequestOf(req.nextUrl.searchParams), { requireEnabled: false });
    if (!resolved.ok) return NextResponse.json(resolved.body, { status: resolved.status });
    const all = req.nextUrl.searchParams.get("all") === "true";
    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (!all && !id) return NextResponse.json({ error: "Pass all=true or id=…" }, { status: 400 });
    const { count } = await db.chatSession.deleteMany({ where: { userId: user.id, assistant: resolved.key, ...(all ? {} : { id }) } });
    return NextResponse.json({ ok: true, deleted: count });
  } catch (e) {
    console.error("DELETE /api/ai/chat/sessions", e);
    return NextResponse.json({ error: "Failed to delete sessions" }, { status: 500 });
  }
}
