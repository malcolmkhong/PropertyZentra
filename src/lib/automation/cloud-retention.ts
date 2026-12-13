/**
 * [INPUT]: depends only on server env values for Cloudflare R2
 * [OUTPUT]: exports archive object key builder and archive envelope builder
 * [POS]: cloud retention contract under src/lib/automation; no upload until R2 keys are configured
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type ArchiveRole = "INVESTOR" | "AGENT";

export type ChatArchiveEnvelope = {
  schema: "propertyzentra.chat-archive.v1";
  tenantId: string;
  role: ArchiveRole;
  sessionId: string;
  exportedAt: string;
  messages: unknown[];
};

export function archiveObjectKey(input: {
  tenantId: string;
  role: ArchiveRole;
  sessionId: string;
  exportedAt: Date;
}): string {
  const year = input.exportedAt.getUTCFullYear();
  return `${encodeURIComponent(input.tenantId)}/${input.role.toLowerCase()}/${year}/${encodeURIComponent(input.sessionId)}.json`;
}

export function chatArchiveEnvelope(input: {
  tenantId: string;
  role: ArchiveRole;
  sessionId: string;
  messages: unknown[];
  now?: Date;
}): ChatArchiveEnvelope {
  return {
    schema: "propertyzentra.chat-archive.v1",
    tenantId: input.tenantId,
    role: input.role,
    sessionId: input.sessionId,
    exportedAt: (input.now ?? new Date()).toISOString(),
    messages: input.messages,
  };
}

export function r2Config(env: Record<string, string | undefined> = process.env): { bucket: string; endpoint: string; accountId: string } | null {
  const bucket = (env.R2_BUCKET ?? "").trim();
  const endpoint = (env.R2_ENDPOINT ?? "").trim();
  const accountId = (env.R2_ACCOUNT_ID ?? "").trim();
  if (!bucket || !endpoint || !accountId) return null;
  return { bucket, endpoint, accountId };
}
