/**
 * [INPUT]: depends on active-user guard, resolveMemoryCaller and listMemorySources from @/features/memory
 * [OUTPUT]: GET /api/account/memory/sources — latest retrieval events with facts the caller can access
 * [POS]: read boundary for the account memory Sources view; ownership is resolved from server-derived scopes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { listMemorySources, resolveMemoryCaller } from "@/features/memory";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    return NextResponse.json({ events: await listMemorySources(await resolveMemoryCaller(user)) });
  } catch {
    return NextResponse.json({ error: "Could not load memory sources." }, { status: 500 });
  }
}
