import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/session";
import { toolsForRole } from "@/lib/ai/tools/catalog";
import { ensureWelcomeGrant, isCreditExempt, isCreditsEnabled } from "@/lib/credits";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// GET /api/ai/chat/capabilities — bootstrap for the floating assistant dock.
// Returns the caller's role-scoped toolset, credits state and session list.
// Guests (no session) get 401 → the dock renders nothing for strangers.
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const role = user.role as "ADMIN" | "AGENT" | "USER";
    const tools = toolsForRole(role).map((t) => ({
      name: t.name,
      title: t.title,
      catalogId: t.catalogId,
      description: t.description,
      argsHint: t.argsHint,
    }));

    const creditsEnabled = await isCreditsEnabled();
    const exempt = await isCreditExempt(role);
    let balanceSen = 0;
    if (creditsEnabled && !exempt) {
      await ensureWelcomeGrant(user.id);
      const me = await db.user.findUnique({ where: { id: user.id }, select: { credits: true } });
      balanceSen = me?.credits ?? 0;
    }

    const sessions = await db.chatSession.findMany({
      where: { userId: user.id, messageCount: { gt: 0 } },
      orderBy: { lastMessageAt: "desc" },
      take: 30,
      select: { id: true, title: true, lastMessageAt: true },
    });

    return NextResponse.json({
      user: { id: user.id, name: user.name, email: user.email, role },
      tools,
      credits: { enabled: creditsEnabled, exempt, balanceSen },
      sessions: sessions.map((s) => ({ ...s, lastMessageAt: s.lastMessageAt.toISOString() })),
    });
  } catch (e) {
    console.error("GET /api/ai/chat/capabilities", e);
    return NextResponse.json({ error: "Failed to load capabilities" }, { status: 500 });
  }
}
