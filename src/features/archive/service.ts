/**
 * [INPUT]: depends on Node crypto, Prisma chat/agency rows, Cloudflare R2 config, and the shared R2 storage boundary
 * [OUTPUT]: exports archiveChatSession, verifyChatArchive, restoreChatArchive, expireChatArchive, listOwnedChatArchives and restoreOwnedChatArchive
 * [POS]: archive storage core of src/features/archive; resolves personal/agency ownership, writes R2 objects and the ChatArchive registry, expires old archive objects, and gates owner restore by owner id
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { db } from "@/lib/core/db";
import { archiveObjectKey, archiveRoleForAssistant, chatArchiveEnvelope, type ArchiveOwnerType, type ArchiveRole } from "@/lib/automation/cloud-retention";
import { deleteR2Object, getR2Object, putR2Object, r2Configured } from "@/lib/storage/r2";

type EncryptedEnvelope = {
  algorithm: "aes-256-gcm";
  salt: string;
  iv: string;
  tag: string;
  data: string;
};

function encryptionKey(): Buffer {
  const secret = (process.env.PROVIDER_KEY_ENCRYPTION_SECRET ?? "").trim();
  if (secret.length < 16) throw new Error("PROVIDER_KEY_ENCRYPTION_SECRET must be at least 16 characters");
  return scryptSync(secret, "propertyzentra-chat-archive-v1", 32);
}

function encrypt(text: string): string {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const envelope: EncryptedEnvelope = {
    algorithm: "aes-256-gcm",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: ciphertext.toString("base64"),
  };
  return JSON.stringify(envelope);
}

function decrypt(text: string): string {
  const envelope = JSON.parse(text) as EncryptedEnvelope;
  if (envelope.algorithm !== "aes-256-gcm") throw new Error("Unsupported archive encryption algorithm");
  const key = scryptSync((process.env.PROVIDER_KEY_ENCRYPTION_SECRET ?? "").trim(), "propertyzentra-chat-archive-v1", 32);
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  const bytes = Buffer.concat([
    decipher.update(Buffer.from(envelope.data, "base64")),
    decipher.final(),
  ]);
  return bytes.toString("utf8");
}

function assertArchiveConfigured(): void {
  if (!r2Configured()) throw new Error("Cloudflare R2 archive credentials are not configured");
}

export type ArchiveOwner = { ownerType: ArchiveOwnerType; tenantId: string };

/** Agency AGENT chats belong to the agency; all other archived chats belong to the user. */
export async function resolveArchiveOwner(userId: string, role: ArchiveRole): Promise<ArchiveOwner> {
  if (role === "AGENT") {
    try {
      const membership = await db.agencyMembership.findUnique({ where: { userId }, select: { agencyId: true } });
      if (membership?.agencyId) return { ownerType: "AGENCY", tenantId: membership.agencyId };
    } catch {
      // Missing agency tables fall back to personal ownership; the user still owns the chat.
    }
  }
  return { ownerType: "USER", tenantId: userId };
}

async function ownerScopes(userId: string): Promise<ArchiveOwner[]> {
  const scopes: ArchiveOwner[] = [{ ownerType: "USER", tenantId: userId }];
  try {
    const membership = await db.agencyMembership.findUnique({ where: { userId }, select: { agencyId: true } });
    if (membership?.agencyId) scopes.push({ ownerType: "AGENCY", tenantId: membership.agencyId });
  } catch {
    // A missing agency table means no agency-owned archives for this caller.
  }
  return scopes;
}

export async function archiveChatSession(input: { sessionId: string }) {
  const session = await db.chatSession.findUnique({
    where: { id: input.sessionId },
    select: { id: true, userId: true, assistant: true, title: true, createdAt: true },
  });
  if (!session) throw new Error("Chat session not found");
  const role = archiveRoleForAssistant(session.assistant);
  if (!role) throw new Error("Only INVESTOR and AGENT chats can be archived");
  const owner = await resolveArchiveOwner(session.userId, role);

  const messages = await db.chatMessage.findMany({
    where: { sessionId: input.sessionId },
    orderBy: { createdAt: "asc" },
    select: { id: true, role: true, content: true, meta: true, model: true, createdAt: true },
  });
  const summaries = await db.aiChatSummary.findMany({
    where: { chatSessionId: input.sessionId },
    orderBy: { createdAt: "asc" },
    select: { id: true, summary: true, tokenEstimate: true, createdAt: true },
  });

  const envelopeText = JSON.stringify(chatArchiveEnvelope({
    ownerType: owner.ownerType,
    tenantId: owner.tenantId,
    role,
    sessionId: session.id,
    messages: [{ title: session.title, assistant: session.assistant, messages, summaries }],
  }));
  const checksum = createHash("sha256").update(envelopeText).digest("hex");
  const encrypted = encrypt(envelopeText);
  const byteLength = Buffer.byteLength(encrypted, "utf8");
  const objectKey = archiveObjectKey({ tenantId: owner.tenantId, role, sessionId: session.id, exportedAt: new Date() });
  assertArchiveConfigured();

  await putR2Object({
    key: objectKey,
    body: Buffer.from(encrypted, "utf8"),
    contentType: "application/json",
    serverSideEncryption: "AES256",
    metadata: { checksum, tenantId: owner.tenantId, ownerType: owner.ownerType, role, sessionId: session.id },
  });

  const stored = await db.chatArchive.upsert({
    where: { objectKey },
    create: {
      tenantId: owner.tenantId,
      role,
      sessionId: session.id,
      objectKey,
      checksum,
      byteLength,
    },
    update: {
      tenantId: owner.tenantId,
      role,
      sessionId: session.id,
      checksum,
      byteLength,
      status: "ACTIVE",
      restoredAt: null,
    },
  });
  return { archiveId: stored.id, objectKey, checksum, tenantId: owner.tenantId, ownerType: owner.ownerType };
}

export async function verifyChatArchive(archiveId: string) {
  const row = await db.chatArchive.findUnique({ where: { id: archiveId } });
  if (!row || row.status !== "ACTIVE") throw new Error("Archive not found or inactive");
  assertArchiveConfigured();

  const object = await getR2Object(row.objectKey);
  if (!object) throw new Error("Archive object not found in R2");
  const decrypted = decrypt(Buffer.from(object.body).toString("utf8"));
  const checksum = createHash("sha256").update(decrypted).digest("hex");
  if (checksum !== row.checksum) throw new Error("Archive checksum mismatch");
  const parsed = JSON.parse(decrypted) as ReturnType<typeof chatArchiveEnvelope>;
  if (parsed.ownerType !== undefined && parsed.ownerType !== "USER" && parsed.ownerType !== "AGENCY") {
    throw new Error("Archive envelope has an unknown owner type");
  }
  if (parsed.sessionId !== row.sessionId || parsed.tenantId !== row.tenantId || parsed.role !== row.role) {
    throw new Error("Archive envelope does not match ChatArchive metadata");
  }
  const payload: ReturnType<typeof chatArchiveEnvelope> = { ...parsed, ownerType: parsed.ownerType ?? "USER" };
  return { row, payload };
}

export async function restoreChatArchive(archiveId: string) {
  const { row, payload } = await verifyChatArchive(archiveId);
  await db.chatArchive.update({ where: { id: row.id }, data: { restoredAt: new Date() } });
  return payload;
}

export type ExpiredChatArchive = {
  archiveId: string;
  tenantId: string;
  role: ArchiveRole;
  sessionId: string;
  objectKey: string;
  byteLength: number;
};

/** Delete the R2 object first, then mark the archive EXPIRED; a storage failure keeps it ACTIVE for retry. */
export async function expireChatArchive(archiveId: string): Promise<ExpiredChatArchive> {
  const row = await db.chatArchive.findUnique({ where: { id: archiveId } });
  if (!row || row.status !== "ACTIVE") throw new Error("Archive not found or inactive");
  assertArchiveConfigured();
  await deleteR2Object(row.objectKey);
  await db.chatArchive.update({ where: { id: row.id }, data: { status: "EXPIRED" } });
  return {
    archiveId: row.id,
    tenantId: row.tenantId,
    role: row.role as ArchiveRole,
    sessionId: row.sessionId,
    objectKey: row.objectKey,
    byteLength: row.byteLength,
  };
}

export type OwnedChatArchive = {
  id: string;
  ownerType: ArchiveOwnerType;
  role: ArchiveRole;
  sessionId: string;
  byteLength: number;
  status: string;
  restoredAt: string | null;
  createdAt: string;
};

/** List active archives owned by this user or their agency; search is bounded to session id. */
export async function listOwnedChatArchives(input: {
  userId: string;
  role?: ArchiveRole;
  query?: string;
  take?: number;
}): Promise<OwnedChatArchive[]> {
  const scopes = await ownerScopes(input.userId);
  const ownerTypeById = new Map(scopes.map((scope) => [scope.tenantId, scope.ownerType]));
  const query = input.query?.trim().slice(0, 100) ?? "";
  const take = Math.min(Math.max(input.take ?? 50, 1), 100);
  const rows = await db.chatArchive.findMany({
    where: {
      status: "ACTIVE",
      tenantId: { in: scopes.map((scope) => scope.tenantId) },
      role: input.role ?? { in: ["INVESTOR", "AGENT"] },
      ...(query ? { sessionId: { contains: query, mode: "insensitive" } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, tenantId: true, role: true, sessionId: true, byteLength: true, status: true, restoredAt: true, createdAt: true },
  });
  return rows.map((row) => ({
    id: row.id,
    ownerType: ownerTypeById.get(row.tenantId) ?? "USER",
    role: row.role as ArchiveRole,
    sessionId: row.sessionId,
    byteLength: row.byteLength,
    status: row.status,
    restoredAt: row.restoredAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

/** Restore one archive only when it belongs to the caller's personal or agency owner scope. */
export async function restoreOwnedChatArchive(input: { archiveId: string; userId: string }) {
  const scopes = await ownerScopes(input.userId);
  const ownerTypeById = new Map(scopes.map((scope) => [scope.tenantId, scope.ownerType]));
  const row = await db.chatArchive.findUnique({ where: { id: input.archiveId }, select: { id: true, tenantId: true, status: true } });
  if (!row || row.status !== "ACTIVE" || !ownerTypeById.has(row.tenantId)) {
    throw new Error("Archive not found or not accessible");
  }
  const payload = await restoreChatArchive(row.id);
  return { payload, ownerType: ownerTypeById.get(row.tenantId) ?? "USER" };
}
