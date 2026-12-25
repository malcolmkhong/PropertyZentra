import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { AssistantProfileError, readAssistantProfile, saveAssistantProfile } from "@/lib/ai/assistants/store";
import { parseAssistantKey } from "@/lib/ai/assistants/types";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ key: string }> };

function assistantNotFound() {
  return NextResponse.json({ error: "Unknown assistant (use admin, agent or member)" }, { status: 404 });
}

// GET /api/admin/assistants/[key] — one profile (key: admin | agent | member)
export async function GET(_req: NextRequest, ctx: RouteContext) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const key = parseAssistantKey((await ctx.params).key);
  if (!key) return assistantNotFound();
  try {
    return NextResponse.json({ profile: await readAssistantProfile(key) });
  } catch (e) {
    console.error("GET /api/admin/assistants/[key]", e);
    return NextResponse.json({ error: "Failed to load the assistant" }, { status: 500 });
  }
}

// PUT /api/admin/assistants/[key] — save edited profile fields (any subset); rules in
// saveAssistantProfile (src/lib/ai/assistants/store.ts). 400 → { error, errors: [{ field, message }] }
export async function PUT(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const key = parseAssistantKey((await ctx.params).key);
  if (!key) return assistantNotFound();
  try {
    const patch = (await req.json().catch(() => null)) as unknown;
    return NextResponse.json(await saveAssistantProfile(key, patch, { id: user.id, name: user.name }));
  } catch (e) {
    if (e instanceof AssistantProfileError) { const refused = serviceErrorBody(e); if (refused) return NextResponse.json({ ...refused.body, errors: e.errors }, { status: refused.status }); }
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PUT /api/admin/assistants/[key]", e);
    return NextResponse.json({ error: "Failed to save the assistant" }, { status: 500 });
  }
}