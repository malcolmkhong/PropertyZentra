import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { readOwnBlock } from "@/lib/genui/interactions";
import { toUiBlock } from "@/lib/genui/store";
import type { BlockEventError, BlockReadResponse } from "@/lib/genui/types";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// GET /api/ai/chat/blocks/[id] — one GenUI block of the signed-in user's chats ({ block }); 404 for another user's or an unknown block.
// Interactions: POST /api/ai/chat/blocks/[id]/events (src/lib/genui/interactions.ts).
export async function GET(_req: Request, ctx: RouteContext) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const block = await readOwnBlock(user.id, id);
    if (!block) return NextResponse.json({ error: "Not found", code: "not_found" } satisfies BlockEventError, { status: 404 });
    return NextResponse.json({ block: toUiBlock(block) } satisfies BlockReadResponse);
  } catch (e) {
    console.error("GET /api/ai/chat/blocks/[id]", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}
