/**
 * [INPUT]: requireActiveUser guard, AI_MEMORY consent, membership-resolved member scopes, prompt screening, update/undo/forget and agency audit services
 * [OUTPUT]: PATCH /api/account/memory/[id] edits/confirms/undoes; DELETE tombstones one fact; agency-scope mutations require explicit sharing permission and write AgencyMemoryAudit rows
 * [POS]: mutation boundary of the account memory UI; id alone resolves a caller-owned scope; edits and confirmations require consent and screened values
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";
import { canWriteAgencyMemory, forgetMemory, recordAgencyMemoryAudit, resolveMemoryCaller, undoMemory, updateMemory } from "@/features/memory";
import { canAccessScope, memberMemoryScopes, normalizeScope, type MemberMemoryCaller } from "@/features/memory/permissions";
import { hasActiveConsent } from "@/features/consent";
import { inspectUntrustedInput } from "@/lib/ai/prompt-safety";
import type { MemoryCategory } from "@/features/memory";

export const dynamic = "force-dynamic";

const CATEGORIES: MemoryCategory[] = ["fact", "preference", "habit", "style", "temporary"];
const KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9 ._-]{1,79}$/;
const VALUE_MAX = 2000;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Readable form of a stored fact value for screening an existing draft on confirmation. */
function storedText(raw: unknown): string {
  try {
    const parsed = JSON.parse(String(raw ?? ""));
    return typeof parsed === "string" ? parsed : JSON.stringify(parsed);
  } catch {
    return String(raw ?? "");
  }
}

/** Resolve a memory id only through scopes this caller owns; returns null for any other row. */
async function ownedMemory(id: string, caller: MemberMemoryCaller) {
  const scopes = memberMemoryScopes(caller).map(normalizeScope).filter((scope) => canAccessScope(caller, scope));
  if (scopes.length === 0) return null;
  const rows = db.aiMemory;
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
  const isUndo = body.undo === true;
  if (!isUndo && !(await hasActiveConsent(user.id, "AI_MEMORY"))) {
    return NextResponse.json({ error: "AI memory is switched off. Turn on AI memory in Account → AI & data consent first.", code: "AI_MEMORY_CONSENT_REQUIRED" }, { status: 403 });
  }
  let safeValue: string | undefined;
  if (body.value !== undefined) {
    const screened = inspectUntrustedInput("memory", text(body.value), VALUE_MAX, { strict: true });
    if (!screened.ok) return NextResponse.json({ error: screened.reason, code: "MEMORY_REJECTED" }, { status: 400 });
    safeValue = screened.text;
  }

  try {
    const caller = await resolveMemoryCaller(user);
    const owned = await ownedMemory(id, caller);
    if (!owned) return NextResponse.json({ error: "Memory record not found." }, { status: 404 });
    if (owned.scope.scopeType === "AGENCY" && !canWriteAgencyMemory(caller)) {
      return NextResponse.json(
        { error: "Agency sharing permission is required to change agency memory.", code: "AGENCY_SHARING_PERMISSION_REQUIRED" },
        { status: 403 },
      );
    }
    const reason = text(body.reason) || "Updated from account memory page";
    if (isUndo) {
      const memory = await undoMemory({ scope: owned.scope, id, actorId: user.id, reason });
      if (owned.scope.scopeType === "AGENCY" && owned.scope.scopeId) {
        await recordAgencyMemoryAudit({
          agencyId: owned.scope.scopeId,
          userId: user.id,
          action: "undone",
          namespace: owned.scope.namespace,
          key: memory.key,
          memoryId: memory.id,
          reason,
        });
      }
      return NextResponse.json({ memory });
    }
    // Confirming an existing draft without a new value still screens the stored text before activation.
    let confirmValue = safeValue;
    if (body.confirm === true && confirmValue === undefined) {
      const screenedExisting = inspectUntrustedInput("memory", storedText(owned.row.value), VALUE_MAX, { strict: true });
      if (!screenedExisting.ok) return NextResponse.json({ error: screenedExisting.reason, code: "MEMORY_REJECTED" }, { status: 400 });
      confirmValue = screenedExisting.text;
    }
    const memory = await updateMemory({
      scope: owned.scope,
      id,
      ...(key ? { key } : {}),
      ...(confirmValue !== undefined ? { value: confirmValue } : {}),
      ...(category ? { category: category as MemoryCategory } : {}),
      confirm: body.confirm === true,
      actorId: user.id,
      reason,
    });
    if (owned.scope.scopeType === "AGENCY" && owned.scope.scopeId) {
      await recordAgencyMemoryAudit({
        agencyId: owned.scope.scopeId,
        userId: user.id,
        action: body.confirm === true ? "confirmed" : "edited",
        namespace: owned.scope.namespace,
        key: memory.key,
        memoryId: memory.id,
        reason,
      });
    }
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
    const caller = await resolveMemoryCaller(user);
    const owned = await ownedMemory(id, caller);
    if (!owned) return NextResponse.json({ error: "Memory record not found." }, { status: 404 });
    if (owned.scope.scopeType === "AGENCY" && !canWriteAgencyMemory(caller)) {
      return NextResponse.json(
        { error: "Agency sharing permission is required to delete agency memory.", code: "AGENCY_SHARING_PERMISSION_REQUIRED" },
        { status: 403 },
      );
    }
    const reason = "Forgotten from account memory page";
    await forgetMemory(owned.scope, owned.row.key, user.id, reason);
    if (owned.scope.scopeType === "AGENCY" && owned.scope.scopeId) {
      await recordAgencyMemoryAudit({
        agencyId: owned.scope.scopeId,
        userId: user.id,
        action: "forgotten",
        namespace: owned.scope.namespace,
        key: owned.row.key,
        memoryId: owned.row.id,
        reason,
      });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not delete memory." }, { status: 400 });
  }
}
