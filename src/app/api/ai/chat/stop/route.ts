import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { stopRunningTurn } from "@/lib/ai/chat-stop";

export const dynamic = "force-dynamic";

// POST /api/ai/chat/stop — { sessionId }: stop the reply being written in this chat (the dock's Stop).
// The turn ends before its next AI call or tool step and stores a "Stopped" reply with what was done
// (meta.stopped); only the AI calls that completed are charged. Works after the stream was detached
// (reload, closed tab). 200 { stopping: true } when a turn was running, { stopping: false } when it had
// already finished; 404 when the chat is not this user's.
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as { sessionId?: unknown };
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
    if (!sessionId) return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
    const session = await db.chatSession.findUnique({ where: { id: sessionId }, select: { userId: true } });
    if (!session || session.userId !== user.id) return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
    return NextResponse.json({ stopping: stopRunningTurn(sessionId) });
  } catch (e) {
    console.error("POST /api/ai/chat/stop", e);
    return NextResponse.json({ error: "Failed to stop the reply" }, { status: 500 });
  }
}
