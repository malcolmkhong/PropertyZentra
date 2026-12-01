import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";
import { runChatTurn, type ChatLanguage } from "@/lib/ai/chat-engine";
import { deductChatUsage, ensureWelcomeGrant, isCreditExempt, isCreditsEnabled } from "@/lib/credits";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// POST /api/ai/chat — { sessionId?, message, language? }
// Role-aware, gate-enforced, credit-metered conversation endpoint.
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const body = (await req.json()) as { sessionId?: string; message?: string; language?: string };
    const message = (body.message ?? "").trim();
    if (!message) return NextResponse.json({ error: "message is required" }, { status: 400 });
    if (message.length > 8000) return NextResponse.json({ error: "message is too long (max 8000 characters)" }, { status: 400 });

    const language: ChatLanguage = body.language === "zh" || body.language === "ms" ? body.language : "en";
    const role = user.role as "ADMIN" | "AGENT" | "USER";

    // Credits: gate the conversation start (welcome grant applies on first use)
    const creditsEnabled = await isCreditsEnabled();
    const exempt = await isCreditExempt(role);
    let creditsLine = "Credit billing is disabled — usage is free.";
    if (creditsEnabled && !exempt) {
      await ensureWelcomeGrant(user.id);
      const me = await db.user.findUnique({ where: { id: user.id }, select: { credits: true } });
      const balance = me?.credits ?? 0;
      if (balance < 5) {
        return NextResponse.json(
          { error: "Your AI credits are running low. Top up on the AI Credits page to continue.", code: "INSUFFICIENT_CREDITS", balanceSen: balance },
          { status: 402 },
        );
      }
      creditsLine = `The user pays for AI usage with credits (balance ${balance} sen ≈ RM ${(balance / 100).toFixed(2)}). Keep answers efficient; avoid unnecessary tool calls.`;
    }

    // Session
    let sessionId = body.sessionId ?? "";
    if (sessionId) {
      const existing = await db.chatSession.findUnique({ where: { id: sessionId } });
      if (!existing || existing.userId !== user.id) return NextResponse.json({ error: "Chat session not found" }, { status: 404 });
    } else {
      const created = await db.chatSession.create({
        data: { userId: user.id, title: message.slice(0, 60), language },
      });
      sessionId = created.id;
    }

    // History (last 20) for context
    const history = await db.chatMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { role: true, content: true },
    });
    history.reverse();

    // Persist user message
    await db.chatMessage.create({ data: { sessionId, role: "USER", content: message } });

    // Conversation turn (tool loop + permission gate)
    const turn = await runChatTurn({
      role,
      language,
      history: history.map((h) => ({ role: h.role as "USER" | "ASSISTANT", content: h.content })),
      userMessage: message,
      userId: user.id,
      userName: user.name || user.email,
      sessionId,
      creditsLine,
    });

    // Credit deduction (usage-based; admins exempt by default)
    let balanceAfter: number | null = null;
    if (creditsEnabled && !exempt && turn.costUsd > 0) {
      const cents = Math.max(1, Math.round(turn.costUsd * 100));
      const deducted = await deductChatUsage(user.id, cents, `AI chat (${turn.model}, ${turn.promptTokens + turn.completionTokens} tokens)`);
      if (!deducted) {
        return NextResponse.json({ error: "Insufficient credits after this turn — top up to continue.", code: "INSUFFICIENT_CREDITS" }, { status: 402 });
      }
      balanceAfter = deducted.balanceAfter;
    }

    // Persist assistant message
    const meta = {
      tools: turn.tools,
      costUsd: Math.round(turn.costUsd * 1000000) / 1000000,
      costSen: balanceAfter === null ? null : undefined,
      promptTokens: turn.promptTokens,
      completionTokens: turn.completionTokens,
      model: turn.model,
      language,
    };
    const assistant = await db.chatMessage.create({
      data: { sessionId, role: "ASSISTANT", content: turn.text, meta: JSON.stringify(meta) },
    });
    await db.chatSession.update({ where: { id: sessionId }, data: { lastMessageAt: new Date(), messageCount: { increment: 2 }, language } });

    return NextResponse.json({
      sessionId,
      message: {
        id: assistant.id,
        role: "ASSISTANT",
        content: assistant.content,
        meta,
        createdAt: assistant.createdAt.toISOString(),
      },
      credits: { enabled: creditsEnabled, exempt, balanceAfter },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Chat failed";
    console.error("POST /api/ai/chat", e);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
