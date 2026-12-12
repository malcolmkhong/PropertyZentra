import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { parseObj } from "@/lib/core/format";
import type { MessageFeedback } from "@/lib/ai/assistants/types";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// PUT /api/ai/chat/messages/[id]/feedback — { value: "up" | "down" | null }: the 👍 / 👎 of one of the
// caller's AI replies, saved in the message's meta.feedback (null clears it). Only own assistant replies.
export async function PUT(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as { value?: unknown };
    if (body.value !== null && body.value !== "up" && body.value !== "down") return NextResponse.json({ error: 'value must be "up", "down" or null' }, { status: 400 });
    const value = body.value as MessageFeedback | null;
    const message = await db.chatMessage.findUnique({ where: { id }, select: { role: true, meta: true, session: { select: { userId: true } } } });
    if (!message || message.session.userId !== user.id || message.role !== "ASSISTANT") return NextResponse.json({ error: "Message not found" }, { status: 404 });
    const meta = parseObj<Record<string, unknown>>(message.meta, {});
    const { feedback: _previous, ...rest } = meta;
    void _previous;
    // optimistic: a concurrent meta write (e.g. a secret being masked) wins and this save is retried by the caller
    const { count } = await db.chatMessage.updateMany({ where: { id, meta: message.meta }, data: { meta: JSON.stringify(value ? { ...rest, feedback: value } : rest) } });
    if (count === 0) return NextResponse.json({ error: "The message changed — try again" }, { status: 409 });
    return NextResponse.json({ ok: true, feedback: value });
  } catch (e) {
    console.error("PUT /api/ai/chat/messages/[id]/feedback", e);
    return NextResponse.json({ error: "Failed to save feedback" }, { status: 500 });
  }
}
