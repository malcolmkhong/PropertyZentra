/**
 * [INPUT]: depends on the shared R2 config from @/lib/storage/r2
 * [OUTPUT]: exports archive object key builder, archive envelope builder, and re-exported r2Config
 * [POS]: cloud retention archive contract under src/lib/automation; keys and envelopes are independent of R2 transport
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export { r2Config } from "@/lib/storage/r2";

export type ArchiveRole = "INVESTOR" | "AGENT";
export type ArchiveOwnerType = "USER" | "AGENCY";

export type ChatArchiveEnvelope = {
  schema: "propertyzentra.chat-archive.v1";
  ownerType?: ArchiveOwnerType;
  tenantId: string;
  role: ArchiveRole;
  sessionId: string;
  exportedAt: string;
  messages: unknown[];
};

/** Only INVESTOR and AGENT chats move to cloud archive; MEMBER chats stay in the account. */
export function archiveRoleForAssistant(assistant: string): ArchiveRole | null {
  if (assistant === "AGENT") return "AGENT";
  if (assistant === "INVESTOR") return "INVESTOR";
  return null;
}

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
  ownerType?: ArchiveOwnerType;
  tenantId: string;
  role: ArchiveRole;
  sessionId: string;
  messages: unknown[];
  now?: Date;
}): ChatArchiveEnvelope {
  return {
    schema: "propertyzentra.chat-archive.v1",
    ownerType: input.ownerType ?? "USER",
    tenantId: input.tenantId,
    role: input.role,
    sessionId: input.sessionId,
    exportedAt: (input.now ?? new Date()).toISOString(),
    messages: input.messages,
  };
}
