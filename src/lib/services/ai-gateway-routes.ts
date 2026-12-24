/**
 * [INPUT]: depends on Prisma AiGatewayRoute rows, provider id validation, audit log and service errors
 * [OUTPUT]: exports listGatewayRoutes, getGatewayProviderPath, setGatewayRoute, deleteGatewayRoute and route view types
 * [POS]: server-side persistence service for gateway-specific provider route mappings; keeps routing out of provider records
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { auditLog } from "@/lib/core/audit";
import { db } from "@/lib/core/db";
import { isAiProviderId } from "@/lib/ai/providers";
import { ServiceError, actorMeta, type ServiceActor } from "./service-utils";

export type GatewayRouteView = {
  id: string;
  gatewayId: string;
  providerId: string;
  providerPath: string;
  updatedAt: string;
};

function validateGatewayId(value: unknown): string {
  const id = String(value ?? "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,60}$/.test(id)) throw new ServiceError("gatewayId must start with a letter or number and use lowercase letters, numbers, _ or -");
  return id;
}

function validateProviderPath(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const path = raw.replace(/^\/+/, "").replace(/\/+$/, "");
  if (path.length > 500) throw new ServiceError("providerPath must be at most 500 characters");
  const safe = path.length > 0 && path.split("/").every((segment) => /^[A-Za-z0-9._~-]+$/.test(segment) && segment !== "." && segment !== "..");
  if (!safe) throw new ServiceError("providerPath must be a relative path without empty, dot or dot-dot segments");
  return path;
}

function view(row: { id: string; gatewayId: string; providerId: string; providerPath: string; updatedAt: Date }): GatewayRouteView {
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

export async function listGatewayRoutes(gatewayId?: string): Promise<GatewayRouteView[]> {
  const id = gatewayId ? validateGatewayId(gatewayId) : undefined;
  const rows = await db.aiGatewayRoute.findMany({
    where: id ? { gatewayId: id } : undefined,
    orderBy: [{ gatewayId: "asc" }, { providerId: "asc" }],
  });
  return rows.map(view);
}

/** Resolve one route mapping; fail soft before the migration is applied in older environments. */
export async function getGatewayProviderPath(gatewayId: string, providerId: string): Promise<string | null> {
  try {
    const row = await db.aiGatewayRoute.findUnique({ where: { gatewayId_providerId: { gatewayId, providerId } } });
    return row?.providerPath ?? null;
  } catch {
    return null;
  }
}

export async function setGatewayRoute(
  input: { gatewayId?: unknown; providerId?: unknown; providerPath?: unknown },
  actor: ServiceActor,
): Promise<GatewayRouteView | null> {
  const gatewayId = validateGatewayId(input.gatewayId);
  const providerId = String(input.providerId ?? "").trim();
  if (!isAiProviderId(providerId)) throw new ServiceError("providerId must be a known static or custom provider id");
  const providerPath = validateProviderPath(input.providerPath);
  if (!providerPath) {
    await deleteGatewayRoute({ gatewayId, providerId }, actor);
    return null;
  }
  const row = await db.aiGatewayRoute.upsert({
    where: { gatewayId_providerId: { gatewayId, providerId } },
    update: { providerPath },
    create: { gatewayId, providerId, providerPath },
  });
  await auditLog({
    source: "admin",
    action: "ai_gateway_route_set",
    message: `Gateway route set for ${providerId} on ${gatewayId} by ${actor.name}`,
    meta: actorMeta(actor, { gatewayId, providerId, providerPath }),
  });
  return view(row);
}

export async function deleteGatewayRoute(
  input: { gatewayId?: unknown; providerId?: unknown },
  actor: ServiceActor,
): Promise<void> {
  const gatewayId = validateGatewayId(input.gatewayId);
  const providerId = String(input.providerId ?? "").trim();
  if (!isAiProviderId(providerId)) throw new ServiceError("providerId must be a known static or custom provider id");
  const existing = await db.aiGatewayRoute.findUnique({ where: { gatewayId_providerId: { gatewayId, providerId } } });
  if (!existing) return;
  await db.aiGatewayRoute.delete({ where: { gatewayId_providerId: { gatewayId, providerId } } });
  await auditLog({
    source: "admin",
    action: "ai_gateway_route_delete",
    message: `Gateway route removed for ${providerId} on ${gatewayId} by ${actor.name}`,
    meta: actorMeta(actor, { gatewayId, providerId }),
  });
}
