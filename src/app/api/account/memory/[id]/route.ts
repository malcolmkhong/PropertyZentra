/**
 * [INPUT]: requireActiveUser guard, server-derived member scopes, and update/undo/forget services
 * [OUTPUT]: PATCH /api/account/memory/[id] — edit/confirm/undo; DELETE — tombstone one fact
 * [POS]: mutation boundary of the account memory UI; id alone resolves a caller-owned scope
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { forgetMemory, undoMemory, updateMemory } from "@/features/memory";
import { canAccessScope, memberMemoryScopes, normalizeScope } from "@/features/memory/permissions";
import type { MemoryCategory } from "@/features/memory";

export const dynamic = "force-dynamic";

const CATEGORIES: MemoryCategory[] = ["fact", "preference", "habit", "style", "temporary"];
const KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9 ._-]{1,79}$/;
const VALUE_MAX = 2000;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Resolve a memory id only through scopes this caller owns; returns null for any other row. */
async function ownedMemory(id: string, caller: { id: string; role: "USER" | "AGENT" | "ADMIN"; agencyId?: string | null }) {
  const scopes = memberMemoryScopes(caller).map(normalizeScope).filter((scope) => canAccessScope(caller, scope));
  if (scopes.length === 0) return null;
  const rows = (db as unknown as { aiMemory?: any }).aiMemory;
  if (!rows) return null;
  for (const scope of scopes) {
    const row = await rows.findFirst({
      where: { id, scopeType: scope.scopeType, scopeId: scope.scopeId, assistant: scope.assistant, namespace: scope.namespace, status: { not: "deleted" } },
    });
    if (row) return { row, scope };
  }
  return null;
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const key = text(body.key);
  const value = text(body.value);
  const category = text(body.category);
  if (category && !CATEGORIES.includes(category as MemoryCategory)) return NextResponse.json({ error: "Invalid category." }, { status: 400 });
  if (key && !KEY_PATTERN.test(key)) return NextResponse.json({ error: "Key must be 2–80 safe characters." }, { status: 400 });
  if (body.value !== undefined && (!text(body.value) || text(body.value).length > VALUE_MAX)) {
    return NextResponse.json({ error: `Value must be 1–${VALUE_MAX} characters.` }, { status: 400 });
  }
  if (body.confirm !== true && !key && !value && !category && body.undo !== true) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  try {
    const owned = await ownedMemory(id, user);
    if (!owned) return NextResponse.json({ error: "Memory record not found." }, { status: 404 });
    const reason = text(body.reason) || "Updated from account memory page";
    if (body.undo === true) {
      const memory = await undoMemory({ scope: owned.scope, id, actorId: user.id, reason });
      return NextResponse.json({ memory });
    }
    const memory = await updateMemory({
      scope: owned.scope,
      id,
      ...(key ? { key } : {}),
      ...(body.value !== undefined ? { value } : {}),
      ...(category ? { category: category as MemoryCategory } : {}),
      confirm: body.confirm === true,
      actorId: user.id,
      reason,
    });
    return NextResponse.json({ memory });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not update memory." }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;
  try {
    const owned = await ownedMemory(id, user);
    if (!owned) return NextResponse.json({ error: "Memory record not found." }, { status: 404 });
    await forgetMemory(owned.scope, owned.row.key, user.id, "Forgotten from account memory page");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not delete memory." }, { status: 400 });
  }
}
