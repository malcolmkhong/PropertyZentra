/**
 * [INPUT]: depends on active-user session, chat assistant resolver, role-filtered assistant model options, billing/credits, tool catalog, AI_MEMORY consent and memory scope count
 * [OUTPUT]: exports dynamic GET handler for /api/ai/chat/capabilities bootstrap payload including memory status and active fact count
 * [POS]: chat capabilities API boundary; filters assistant models by catalog assignedRoles for the signed-in user's role
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { toolsForRole } from "@/lib/ai/tools/catalog";
import { dailyFreeAllowance, ensureWelcomeGrant, nextFreeReset } from "@/lib/payments/credits";
import { assistantRequestOf, resolveChatAssistant } from "@/lib/ai/chat-assistant";
import { assistantModelOptions, preferredModelOf } from "@/lib/ai/assistants/models";
import { chatBilling } from "@/lib/ai/assistants/billing";
import { fallbackDefaultModel, isChoiceAllowed } from "@/lib/ai/assistants/profiles";
import { ASSISTANT_ACTOR_ROLE, AUTO_MODEL, type CapabilitiesAssistant, type ModelChoice } from "@/lib/ai/assistants/types";
import { db } from "@/lib/core/db";
import { hasActiveConsent } from "@/features/consent";
import { countActiveMemory, resolveMemoryCaller } from "@/features/memory";
import { resolveChatMemoryScopes } from "@/lib/ai/chat-memory-context";

export const dynamic = "force-dynamic";

// GET /api/ai/chat/capabilities?assistant=admin|agent|member (or ?path=/current/page) — bootstrap for the dock.
// Returns the assistant (name, greeting, starters, models with prices, the selected model), its enabled
// tools, the credits state and THIS assistant's sessions. 401 signed out, 403 not eligible, 400 unknown
// assistant; a switched-off assistant answers 200 with `assistant.enabled: false` and nothing else.
export async function GET(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const resolved = await resolveChatAssistant(user, assistantRequestOf(req.nextUrl.searchParams), { requireEnabled: false });
    if (!resolved.ok) return NextResponse.json(resolved.body, { status: resolved.status });
    const { key, profile } = resolved;
    const role = user.role as "ADMIN" | "AGENT" | "USER";
    const me = { id: user.id, name: user.name, email: user.email, role };
    if (!profile.enabled) {
      return NextResponse.json({ user: me, assistant: { key, name: profile.name, greeting: "", starters: [], models: [], selectedModel: "", enabled: false }, tools: [], sessions: [], memory: { enabled: false, activeCount: 0 } });
    }

    // the user's remembered choice (their latest chat on this assistant) while it is still allowed
    const preferred = await preferredModelOf(user.id, key);
    const defaultChoice: ModelChoice = isChoiceAllowed(profile, profile.defaultModel) ? profile.defaultModel : fallbackDefaultModel(profile.models);
    const selectedModel: ModelChoice = preferred && isChoiceAllowed(profile, preferred) ? preferred : defaultChoice;
    const models = await assistantModelOptions(profile, role);
    const assistant: CapabilitiesAssistant = { key, name: profile.name, greeting: profile.greeting, starters: profile.starters, models, selectedModel, enabled: true };

    // credits: priced at the selected model (Auto: the first allowed model, as a guide; each reply shows its own)
    const priceRef = selectedModel === AUTO_MODEL ? profile.models[0]?.ref : selectedModel;
    const billing = priceRef ? await chatBilling(user, profile, priceRef) : null;
    let balanceSen = 0;
    const allowance = billing?.charged ? await dailyFreeAllowance(user.id) : null;
    if (billing?.charged) {
      await ensureWelcomeGrant(user.id);
      balanceSen = (await db.user.findUnique({ where: { id: user.id }, select: { credits: true } }))?.credits ?? 0;
    }

    const tools = toolsForRole(ASSISTANT_ACTOR_ROLE[key])
      .filter((t) => profile.tools.includes(t.name))
      .map((t) => ({ name: t.name, title: t.title, catalogId: t.catalogId, description: t.description, argsHint: t.argsHint }));
    const sessions = await db.chatSession.findMany({
      where: { userId: user.id, assistant: key, messageCount: { gt: 0 } },
      orderBy: { lastMessageAt: "desc" },
      take: 30,
      select: { id: true, title: true, lastMessageAt: true, creditsSen: true, model: true },
    });
    const memoryEnabled = await hasActiveConsent(user.id, "AI_MEMORY");
    let memoryCount = 0;
    if (memoryEnabled) {
      const caller = key === "AGENT" ? await resolveMemoryCaller(user) : { id: user.id, role: user.role };
      const scopes = resolveChatMemoryScopes({ assistant: key, account: caller, sessionId: "" });
      if (scopes) memoryCount = await countActiveMemory(scopes.read).catch(() => 0);
    }

    return NextResponse.json({
      user: me,
      assistant,
      tools,
      memory: { enabled: memoryEnabled, activeCount: memoryCount },
      credits: {
        enabled: billing?.creditsEnabled ?? false,
        exempt: billing?.exempt ?? false,
        // charged: this user pays on this assistant (credits on, role not exempt, assistant charges)
        charged: billing?.charged ?? false,
        balanceSen,
        // what a reply costs per 1,000 tokens with the selected model (null when not charged)
        priceSenPer1k: billing?.charged ? billing.senPer1k : null,
        minimumBalanceSen: billing?.minimumBalanceSen ?? 0,
        // free messages per Malaysia day for a paying user (0 = none) and how many are left today
        dailyFreeMessages: allowance?.dailyFreeMessages ?? 0,
        freeMessagesLeft: allowance?.freeMessagesLeft ?? 0,
        // when the daily free messages start again: the next midnight in Malaysia (ISO)
        freeResetsAt: allowance?.freeResetsAt ?? nextFreeReset(),
      },
      sessions: sessions.map((s) => ({ ...s, lastMessageAt: s.lastMessageAt.toISOString() })),
    });
  } catch (e) {
    console.error("GET /api/ai/chat/capabilities", e);
    return NextResponse.json({ error: "Failed to load capabilities" }, { status: 500 });
  }
}
