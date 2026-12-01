import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// GET /api/ai/chat/sessions/[id] — full message history of one session (owner-only)
export async function GET(_req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const session = await db.chatSession.findUnique({ where: { id } });
    if (!session || session.userId !== user.id) return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
    const messages = await db.chatMessage.findMany({
      where: { sessionId: id },
      orderBy: { createdAt: "asc" },
      take: 200,
      select: { id: true, role: true, content: true, meta: true, createdAt: true },
    });
    return NextResponse.json({
      session: { id: session.id, title: session.title, language: session.language },
      messages: messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString(), meta: m.meta ? JSON.parse(m.meta) : null })),
    });
  } catch (e) {
    console.error("GET /api/ai/chat/sessions/[id]", e);
    return NextResponse.json({ error: "Failed to load chat" }, { status: 500 });
  }
}

// DELETE /api/ai/chat/sessions/[id]
export async function DELETE(_req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const session = await db.chatSession.findUnique({ where: { id } });
    if (!session || session.userId !== user.id) return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
    await db.chatSession.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/ai/chat/sessions/[id]", e);
    return NextResponse.json({ error: "Failed to delete session" }, { status: 500 });
  }
}
