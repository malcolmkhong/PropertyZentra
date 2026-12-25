/**
 * [INPUT]: depends on Prisma Agency/AgencyMembership/AgencyMemoryAudit tables and MemberMemoryCaller from ./permissions
 * [OUTPUT]: exports loadAgencyMembership(), resolveMemoryCaller(), recordAgencyMemoryAudit(), admin agency sharing rule readers/mutators, and membership sync helpers
 * [POS]: server-only authoritative agency resolver and audit layer for src/features/memory; free-text User.agency never grants memory access
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { AgencyContext, MemberMemoryCaller } from "./permissions";

export type AgencyMembershipInfo = AgencyContext & {
  role: string;
};

export type AgencyMemoryAuditAction = "proposed" | "confirmed" | "edited" | "undone" | "forgotten";

export type AdminAgencySharingRule = {
  id: string;
  name: string;
  memorySharingEnabled: boolean;
  members: Array<{
    userId: string;
    name: string;
    email: string;
    role: string;
    canShareMemory: boolean;
  }>;
};

export type AdminUnassignedAgent = {
  id: string;
  name: string;
  email: string;
  agency: string | null;
};

export type AgencySharingRulesPayload = {
  agencies: AdminAgencySharingRule[];
  unassignedAgents: AdminUnassignedAgent[];
};

function normalizeAgencyName(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

/** Read the caller's authoritative agency membership. Missing table or row means no agency scope. */
export async function loadAgencyMembership(userId: string): Promise<AgencyMembershipInfo | null> {
  if (!userId) return null;
  try {
    const row = await db.agencyMembership.findUnique({
      where: { userId },
      select: {
        agencyId: true,
        role: true,
        canShareMemory: true,
        agency: { select: { name: true, memorySharingEnabled: true } },
      },
    });
    if (!row) return null;
    return {
      agencyId: row.agencyId,
      agencyName: row.agency.name,
      role: row.role,
      sharingEnabled: row.agency.memorySharingEnabled,
      canShareMemory: row.canShareMemory,
    };
  } catch {
    return null;
  }
}

/** Enrich a fresh account record with membership fields consumed by the pure permission boundary. */
export async function resolveMemoryCaller(user: { id: string; role: string }): Promise<MemberMemoryCaller> {
  const membership = await loadAgencyMembership(user.id);
  return {
    id: user.id,
    role: user.role as MemberMemoryCaller["role"],
    agencyId: membership?.agencyId ?? null,
    agencyName: membership?.agencyName ?? null,
    agencySharingEnabled: membership?.sharingEnabled ?? false,
    canShareAgencyMemory: membership?.canShareMemory ?? false,
  };
}

/** Immutable audit row for every agency-shared memory write or proposal. */
export async function recordAgencyMemoryAudit(input: {
  agencyId: string;
  userId: string;
  action: AgencyMemoryAuditAction;
  namespace: string;
  key: string;
  memoryId?: string | null;
  reason?: string | null;
}): Promise<void> {
  try {
    await db.agencyMemoryAudit.create({
      data: {
        agencyId: input.agencyId,
        userId: input.userId,
        action: input.action,
        namespace: input.namespace,
        key: input.key,
        memoryId: input.memoryId ?? null,
        reason: input.reason ?? null,
      },
    });
  } catch (e) {
    console.error("[memory] agency audit write failed:", e);
  }
}

/** Admin sharing-rules view: every agency, its members, and approved agents without a membership. */
export async function listAgencySharingRules(): Promise<AgencySharingRulesPayload> {
  try {
    const [agencies, unassigned] = await Promise.all([
      db.agency.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          memorySharingEnabled: true,
          memberships: {
            orderBy: { createdAt: "asc" },
            select: {
              userId: true,
              role: true,
              canShareMemory: true,
              user: { select: { name: true, email: true } },
            },
          },
        },
      }),
      db.user.findMany({
        where: { role: "AGENT", agentStatus: "APPROVED", agencyMembership: { is: null } },
        orderBy: { name: "asc" },
        take: 100,
        select: { id: true, name: true, email: true, agency: true },
      }),
    ]);
    return {
      agencies: agencies.map((agency) => ({
        id: agency.id,
        name: agency.name,
        memorySharingEnabled: agency.memorySharingEnabled,
        members: agency.memberships.map((membership) => ({
          userId: membership.userId,
          name: membership.user.name,
          email: membership.user.email,
          role: membership.role,
          canShareMemory: membership.canShareMemory,
        })),
      })),
      unassignedAgents: unassigned,
    };
  } catch {
    return { agencies: [], unassignedAgents: [] };
  }
}

export async function setAgencySharingEnabled(agencyId: string, enabled: boolean): Promise<boolean> {
  const result = await db.agency.updateMany({ where: { id: agencyId }, data: { memorySharingEnabled: enabled } });
  return result.count > 0;
}

export async function setAgencyMemberSharing(userId: string, canShareMemory: boolean): Promise<boolean> {
  const result = await db.agencyMembership.updateMany({ where: { userId }, data: { canShareMemory } });
  return result.count > 0;
}

/** Admin assigns or moves one approved agent into an agency; creates the agency when new. */
export async function assignAgencyMembership(input: {
  userId: string;
  agencyName: string;
  canShareMemory?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const name = normalizeAgencyName(input.agencyName);
  if (name.length < 2 || name.length > 120) return { ok: false, error: "Agency name must be 2–120 characters." };
  const user = await db.user.findUnique({ where: { id: input.userId }, select: { id: true, role: true, agentStatus: true } });
  if (!user) return { ok: false, error: "Agent not found." };
  if (user.role !== "AGENT" || user.agentStatus !== "APPROVED") return { ok: false, error: "Only approved agents can join an agency." };
  const agency = await db.agency.upsert({ where: { name }, create: { name }, update: {}, select: { id: true } });
  const canShare = input.canShareMemory === true;
  await db.agencyMembership.upsert({
    where: { userId: input.userId },
    create: { agencyId: agency.id, userId: input.userId, role: "MEMBER", canShareMemory: canShare },
    update: { agencyId: agency.id, canShareMemory: canShare },
  });
  return { ok: true };
}

/** Sync membership when an agent is approved or reinstated; never enables sharing permission. */
export async function syncAgencyMembershipForApprovedAgent(userId: string): Promise<void> {
  try {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { role: true, agentStatus: true, agency: true },
    });
    const name = normalizeAgencyName(user?.agency);
    if (!user || user.role !== "AGENT" || user.agentStatus !== "APPROVED" || name.length < 2) return;
    const agency = await db.agency.upsert({ where: { name }, create: { name }, update: {}, select: { id: true } });
    await db.agencyMembership.upsert({
      where: { userId },
      create: { agencyId: agency.id, userId, role: "MEMBER", canShareMemory: false },
      update: { agencyId: agency.id },
    });
  } catch (e) {
    console.error("[memory] agency membership sync failed:", e);
  }
}

/** Profile agency edits revoke membership until an admin assigns the agent again. */
export async function detachAgencyMembership(userId: string): Promise<void> {
  try {
    await db.agencyMembership.deleteMany({ where: { userId } });
  } catch (e) {
    console.error("[memory] agency membership detach failed:", e);
  }
}
