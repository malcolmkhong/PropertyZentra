/**
 * [INPUT]: requireActiveUser guard, AI_MEMORY consent, membership-resolved member scopes, prompt screening, commitMemory/proposeMemory and agency audit services
 * [OUTPUT]: GET lists scoped memories plus agency context; POST creates an active fact or a draft proposal, forcing agency writes through the proposal flow with explicit permission and audit
 * [POS]: write boundary of the account memory UI; consent, permission, screening and audit are checked before any agency memory becomes active
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import {
  AGENCY_WORK,
  agencyContextFromCaller,
  canWriteAgencyMemory,
  commitMemory,
  expireMemory,
  listMemory,
  proposeMemory,
  recordAgencyMemoryAudit,
  resolveMemoryCaller,
} from "@/features/memory";
import { memberMemoryScopes, memberScopeFor } from "@/features/memory/permissions";
import { hasActiveConsent } from "@/features/consent";
import { inspectUntrustedInput } from "@/lib/ai/prompt-safety";
import type { MemoryCategory } from "@/features/memory";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const caller = await resolveMemoryCaller(user);
    const scopes = memberMemoryScopes(caller);
    await Promise.all(scopes.map((scope) => expireMemory(scope)));
    const grouped = await Promise.all(scopes.map((scope) => listMemory(scope, caller)));
    return NextResponse.json({
      memories: grouped.flat(),
      scopes: scopes.map((scope) => ({ namespace: scope.namespace, scopeType: scope.scopeType })),
      agency: agencyContextFromCaller(caller),
    });
  } catch {
    return NextResponse.json({ error: "Could not load your memory." }, { status: 500 });
  }
}

const CATEGORIES: MemoryCategory[] = ["fact", "preference", "habit", "style", "temporary"];
const KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9 ._-]{1,79}$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const key = text(body.key);
  const value = text(body.value);
  const namespace = text(body.namespace);
  const category = text(body.category);
  if (!KEY_PATTERN.test(key)) return NextResponse.json({ error: "Key must be 2–80 safe characters." }, { status: 400 });
  if (!value || value.length > 2000) return NextResponse.json({ error: "Value must be 1–2000 characters." }, { status: 400 });
  if (category && !CATEGORIES.includes(category as MemoryCategory)) return NextResponse.json({ error: "Invalid category." }, { status: 400 });
  const caller = await resolveMemoryCaller(user);
  const scope = memberScopeFor(caller, namespace);
  if (!scope) {
    if (namespace === AGENCY_WORK && caller.agencyId && !caller.agencySharingEnabled) {
      return NextResponse.json(
        { error: "Agency memory sharing is switched off by an admin.", code: "AGENCY_SHARING_DISABLED" },
        { status: 403 },
      );
    }
    return NextResponse.json({ error: "Memory namespace is not available to this account." }, { status: 403 });
  }
  const agencyScope = scope.scopeType === "AGENCY";
  if (agencyScope && !canWriteAgencyMemory(caller)) {
    return NextResponse.json(
      { error: "Agency sharing permission is required. Ask an admin to grant permission to propose agency memory.", code: "AGENCY_SHARING_PERMISSION_REQUIRED" },
      { status: 403 },
    );
  }
  if (!(await hasActiveConsent(user.id, "AI_MEMORY"))) {
    return NextResponse.json({ error: "AI memory is switched off. Turn on AI memory in Account → AI & data consent first.", code: "AI_MEMORY_CONSENT_REQUIRED" }, { status: 403 });
  }
  const screened = inspectUntrustedInput("memory", value, 2000, { strict: true });
  if (!screened.ok) return NextResponse.json({ error: screened.reason, code: "MEMORY_REJECTED" }, { status: 400 });
  const safeValue = screened.text;

  try {
    // Agency writes always enter as proposals, even when the browser requests an active save.
    const draft = agencyScope || body.draft === true;
    const memory = draft
      ? await proposeMemory({ scope, key, value: safeValue, category: (category || "fact") as MemoryCategory, confidence: agencyScope ? 0.6 : 0.5, actorId: user.id })
      : await commitMemory({ scope, key, value: safeValue, category: (category || "fact") as MemoryCategory, sourceType: "user_explicit", confidence: 0.9, actorId: user.id, reason: "Created from account memory page" });
    if (agencyScope && scope.scopeId) {
      await recordAgencyMemoryAudit({
        agencyId: scope.scopeId,
        userId: user.id,
        action: "proposed",
        namespace: scope.namespace,
        key,
        memoryId: memory.id,
        reason: "Agent agency memory proposal",
      });
    }
    return NextResponse.json({ memory }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not save memory." }, { status: 400 });
  }
}
