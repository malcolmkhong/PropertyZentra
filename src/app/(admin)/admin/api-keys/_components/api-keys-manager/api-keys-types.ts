/** API keys manager — shared types and small pure helpers. */
import { splitList } from "@/lib/core/format";

export type OwnerType = "USER" | "AGENT" | "ADMIN";

export type ApiKeyRow = {
  id: string;
  name: string;
  ownerType: OwnerType;
  ownerId: string;
  prefix: string;
  scopes: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  requestCount: number;
  createdAt: string;
  owner: { name: string; email: string; role: string; status: string; agentStatus: string };
};

export type SubscriptionRow = {
  id: string;
  ownerType: string;
  ownerId: string;
  plan: string;
  status: "ACTIVE" | "CANCELLED";
  startedAt: string;
  expiresAt: string;
  grantedBy: string | null;
  note: string | null;
  owner: { name: string; email: string };
};

export type CatalogEntry = { resource: string; description: string };

export type ApiKeysData = {
  keys: ApiKeyRow[];
  subscriptions: SubscriptionRow[];
  catalog: CatalogEntry[];
  disabledResources?: string[];
};

/** One selectable scope in the Issue API Key dialog. */
export type ScopeOption = { value: string; description: string };

/** The API returns scopes as a string — tolerate "*" alone, a JSON array string, or comma-separated values. */
export function parseScopes(raw: string): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (trimmed === "*") return ["*"];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // not JSON — fall through to comma-separated parsing
  }
  return splitList(trimmed);
}
