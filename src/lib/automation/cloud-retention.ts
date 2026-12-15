/**
 * [INPUT]: depends on the shared R2 config from @/lib/storage/r2
 * [OUTPUT]: exports archive object key builder, archive envelope builder, and re-exported r2Config
 * [POS]: cloud retention archive contract under src/lib/automation; keys and envelopes are independent of R2 transport
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export { r2Config } from "@/lib/storage/r2";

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
