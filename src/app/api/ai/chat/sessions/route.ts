import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// GET /api/ai/chat/sessions — the signed-in user's recent sessions (90-day retention is enforced by the scheduler)
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const sessions = await db.chatSession.findMany({
      where: { userId: user.id, messageCount: { gt: 0 } },
      orderBy: { lastMessageAt: "desc" },
      take: 30,
      select: { id: true, title: true, language: true, messageCount: true, lastMessageAt: true },
    });
    return NextResponse.json({
      sessions: sessions.map((s) => ({ ...s, lastMessageAt: s.lastMessageAt.toISOString() })),
    });
  } catch (e) {
    console.error("GET /api/ai/chat/sessions", e);
    return NextResponse.json({ error: "Failed to load sessions" }, { status: 500 });
  }
}

// DELETE /api/ai/chat/sessions?all=true — clear history
export async function DELETE(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const all = req.nextUrl.searchParams.get("all") === "true";
    await db.chatSession.deleteMany({ where: { userId: user.id, ...(all ? {} : { id: req.nextUrl.searchParams.get("id") ?? "" }) } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/ai/chat/sessions", e);
    return NextResponse.json({ error: "Failed to delete sessions" }, { status: 500 });
  }
}
