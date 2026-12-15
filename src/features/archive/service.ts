/**
 * [INPUT]: depends on Node crypto, Prisma chat rows, Cloudflare R2 config, and the shared R2 storage boundary
 * [OUTPUT]: exports encrypted archive upload and verified restore functions
 * [POS]: archive storage core of src/features/archive; writes R2 objects and the ChatArchive registry
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { db } from "@/lib/core/db";
import { archiveObjectKey, chatArchiveEnvelope, type ArchiveRole } from "@/lib/automation/cloud-retention";
import { getR2Object, putR2Object, r2Configured } from "@/lib/storage/r2";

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

export async function archiveChatSession(input: {
  sessionId: string;
  tenantId: string;
  role: ArchiveRole;
}) {
  if (input.role !== "INVESTOR" && input.role !== "AGENT") throw new Error("Archive role must be INVESTOR or AGENT");
  const session = await db.chatSession.findUnique({
    where: { id: input.sessionId },
    select: { id: true, userId: true, assistant: true, title: true, createdAt: true },
  });
  if (!session) throw new Error("Chat session not found");
  if (session.userId !== input.tenantId) throw new Error("Chat session does not belong to tenant");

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
    tenantId: input.tenantId,
    role: input.role,
    sessionId: input.sessionId,
    messages: [{ title: session.title, assistant: session.assistant, messages, summaries }],
  }));
  const checksum = createHash("sha256").update(envelopeText).digest("hex");
  const encrypted = encrypt(envelopeText);
  const byteLength = Buffer.byteLength(encrypted, "utf8");
  const objectKey = archiveObjectKey({ ...input, exportedAt: new Date() });
  assertArchiveConfigured();

  await putR2Object({
    key: objectKey,
    body: Buffer.from(encrypted, "utf8"),
    contentType: "application/json",
    serverSideEncryption: "AES256",
    metadata: { checksum, tenantId: input.tenantId, role: input.role, sessionId: input.sessionId },
  });

  const stored = await db.chatArchive.upsert({
    where: { objectKey },
    create: {
      tenantId: input.tenantId,
      role: input.role,
      sessionId: input.sessionId,
      objectKey,
      checksum,
      byteLength,
    },
    update: {
      tenantId: input.tenantId,
      role: input.role,
      sessionId: input.sessionId,
      checksum,
      byteLength,
      status: "ACTIVE",
      restoredAt: null,
    },
  });
  return { archiveId: stored.id, objectKey, checksum };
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
  const payload = JSON.parse(decrypted) as ReturnType<typeof chatArchiveEnvelope>;
  if (payload.sessionId !== row.sessionId || payload.tenantId !== row.tenantId || payload.role !== row.role) {
    throw new Error("Archive envelope does not match ChatArchive metadata");
  }
  return { row, payload };
}

export async function restoreChatArchive(archiveId: string) {
  const { row, payload } = await verifyChatArchive(archiveId);
  await db.chatArchive.update({ where: { id: row.id }, data: { restoredAt: new Date() } });
  return payload;
}
