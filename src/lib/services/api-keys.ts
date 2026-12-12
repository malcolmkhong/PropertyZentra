/**
 * API key issue / revoke rules — the single place for them. Used by /api/admin/api-keys (POST),
 * /api/admin/api-keys/[id] (DELETE) and the AI assistant's api_key_create / api_key_revoke tools.
 *
 *   ownerType  USER | AGENT | ADMIN — must equal the owner account's role at issuance
 *              (the v1 gate re-checks it on every request)
 *   scopes     "*" (default) or registered scope names; unknown scopes are refused
 *   plaintext  returned once by createApiKey and never stored (only its hash is)
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { generateApiKey } from "@/lib/api/keys";
import { API_SCOPE_CATALOG, resolveApiRule } from "@/lib/api/registry";
import { ServiceError, actorMeta, type ServiceActor } from "./service-utils";

const API_KEY_OWNER_TYPES = ["USER", "AGENT", "ADMIN"] as const;

/** Scope list ("*" when empty or when "*" is included) checked against the v1 registry; stored comma-separated. */
function parseApiKeyScopes(raw: unknown): string {
  const list = (Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [])
    .map((scope) => String(scope).trim())
    .filter(Boolean);
  if (list.length === 0 || list.includes("*")) return "*";
  const validScopes = new Set(
    API_SCOPE_CATALOG.flatMap((resource) => {
      const rule = resolveApiRule(`/api/v1/${resource.resource}`);
      return rule ? [rule.readScope, rule.writeScope] : [];
    }),
  );
  const unknownScopes = list.filter((scope) => !validScopes.has(scope));
  if (unknownScopes.length > 0) throw new ServiceError(`Unknown scope(s): ${unknownScopes.join(", ")}. Valid: *, ${[...validScopes].join(", ")}`);
  return Array.from(new Set(list)).join(",");
}

/** Issue a key for the account with ownerEmail. Returns the stored key row and the one-time plaintext. */
export async function createApiKey(input: { ownerType?: unknown; ownerEmail?: unknown; name?: unknown; scopes?: unknown }, actor: ServiceActor) {
  const ownerType = String(input.ownerType ?? "").trim().toUpperCase();
  if (!(API_KEY_OWNER_TYPES as readonly string[]).includes(ownerType)) throw new ServiceError("ownerType must be USER, AGENT or ADMIN.");
  const ownerEmail = String(input.ownerEmail ?? "").trim().toLowerCase();
  if (!ownerEmail) throw new ServiceError("ownerEmail is required.");
  const name = String(input.name ?? "").trim();
  if (!name) throw new ServiceError("A key name is required.");

  const owner = await db.user.findUnique({ where: { email: ownerEmail }, select: { id: true, role: true } });
  if (!owner) throw new ServiceError(`No account found for ${ownerEmail}.`, 404);
  if (owner.role !== ownerType) throw new ServiceError(`Account ${ownerEmail} has role ${owner.role}, which does not match key type ${ownerType}.`);
  const scopes = parseApiKeyScopes(input.scopes);

  const generated = generateApiKey();
  const key = await db.apiKey.create({
    data: { name, ownerType, ownerId: owner.id, prefix: generated.prefix, hash: generated.hash, scopes },
    select: { id: true, name: true, prefix: true, scopes: true, createdAt: true },
  });
  await auditLog({
    source: "admin",
    action: "api_key_create",
    message: `API key "${key.name}" (${key.prefix}) issued for ${ownerEmail} (${ownerType})`,
    meta: actorMeta(actor, { keyId: key.id, prefix: key.prefix, ownerEmail, ownerType, scopes }),
  });
  return { key, ownerEmail, ownerType, plaintext: generated.plaintext };
}

/**
 * Revoke a key by id or display prefix (soft delete — the v1 gate filters on revokedAt: null, so it
 * is refused from the next request). Idempotent: an already revoked key keeps its revokedAt.
 */
export async function revokeApiKey(idOrPrefix: string, actor: ServiceActor) {
  const matches = await db.apiKey.findMany({
    where: { OR: [{ id: idOrPrefix }, { prefix: idOrPrefix }] },
    select: { id: true, name: true, prefix: true, revokedAt: true },
    take: 2,
  });
  if (matches.length === 0) throw new ServiceError("API key not found.", 404);
  if (matches.length > 1) throw new ServiceError("That prefix matches more than one key — pass the key id instead.");
  const key = matches[0];
  if (key.revokedAt) return { key, alreadyRevoked: true };

  await db.apiKey.update({ where: { id: key.id }, data: { revokedAt: new Date() } });
  await auditLog({
    source: "admin",
    action: "api_key_revoke",
    message: `API key "${key.name}" (${key.prefix}) revoked`,
    meta: actorMeta(actor, { keyId: key.id, prefix: key.prefix }),
  });
  return { key, alreadyRevoked: false };
}
