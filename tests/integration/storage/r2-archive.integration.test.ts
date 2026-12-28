/**
 * Workflow integration test for encrypted R2 chat archive and verified restore.
 * Real R2, real Neon, real encryption secret. No mocked S3 client.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { archiveChatSession, restoreChatArchive } from "@/features/archive";
import { r2Config } from "@/lib/automation/cloud-retention";
import { deleteR2Object } from "@/lib/storage/r2";
import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";

const SESSION_ID = `archive-workflow-${Date.now()}`;
let archiveId = "";
let objectKey = "";
let userId = "";

beforeAll(async () => {
  const config = r2Config();
  if (!config || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
    throw new Error("R2 archive credentials are required for the workflow test");
  }
  if ((process.env.PROVIDER_KEY_ENCRYPTION_SECRET ?? "").trim().length < 16) {
    throw new Error("PROVIDER_KEY_ENCRYPTION_SECRET must be at least 16 characters");
  }
  const user = await db.user.findFirst({ where: { role: { in: ["AGENT", "ADMIN"] } }, select: { id: true } });
  if (!user) throw new Error("An agent/admin test user is required");
  userId = user.id;
  await db.chatSession.create({
    data: {
      id: SESSION_ID,
      userId,
      assistant: "AGENT",
      title: "Archive workflow session",
      messages: {
        create: [
          { role: "USER", content: "Archive this workflow message." },
          { role: "ASSISTANT", content: "Archived for integration verification.", model: "test:model" },
        ],
      },
    },
  });
}, 240_000);

afterAll(async () => {
  const config = r2Config();
  if (config && objectKey && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY) {
    const client = new S3Client({
      forcePathStyle: true,
      region: "auto",
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    });
    await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: objectKey })).catch(() => undefined);
  }
  await db.chatArchive.deleteMany({ where: { sessionId: SESSION_ID } });
  await db.chatMessage.deleteMany({ where: { sessionId: SESSION_ID } });
  await db.chatSession.delete({ where: { id: SESSION_ID } }).catch(() => undefined);
  await db.$disconnect();
});

describe("encrypted R2 archive", () => {
  test("uploads an encrypted archive and records verified metadata", async () => {
    const result = await archiveChatSession({ sessionId: SESSION_ID });
    archiveId = result.archiveId;
    objectKey = result.objectKey;
    expect(result.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(result.objectKey).toContain("agent");
    expect(["USER", "AGENCY"]).toContain(result.ownerType);
    const row = await db.chatArchive.findUnique({ where: { id: archiveId } });
    expect(row?.status).toBe("ACTIVE");
    expect(row?.sessionId).toBe(SESSION_ID);
    expect(row?.tenantId).toBe(result.tenantId);
    expect(row?.checksum).toBe(result.checksum);
  });

  test("restores only after checksum verification", async () => {
    const payload = await restoreChatArchive(archiveId);
    expect(payload.schema).toBe("propertyzentra.chat-archive.v1");
    expect(payload.sessionId).toBe(SESSION_ID);
    expect(["USER", "AGENCY"]).toContain(payload.ownerType ?? "USER");
    expect(JSON.stringify(payload)).toContain("Archive this workflow message.");
    const row = await db.chatArchive.findUnique({ where: { id: archiveId } });
    expect(row?.restoredAt).not.toBeNull();
  });

  test("re-archiving the same session updates checksum and byte metadata", async () => {
    const first = await db.chatArchive.findUnique({ where: { id: archiveId } });
    expect(first).toBeTruthy();
    const again = await archiveChatSession({ sessionId: SESSION_ID });
    expect(again.archiveId).toBe(archiveId);
    expect(again.objectKey).toBe(objectKey);
    expect(again.checksum).not.toBe(first?.checksum);
    const row = await db.chatArchive.findUnique({ where: { id: archiveId } });
    expect(row?.checksum).toBe(again.checksum);
    expect(row?.restoredAt).toBeNull();
    const restored = await restoreChatArchive(archiveId);
    expect(JSON.stringify(restored)).toContain("Archive this workflow message.");
  });

  test("agency-owned AGENT chats archive under the agency id", async () => {
    const stamp = Date.now();
    const sessionId = `archive-agency-session-${stamp}`;
    const tempUser = await db.user.create({
      data: { email: `archive-agency-${stamp}@example.com`, name: "Archive Agency Agent", role: "AGENT", agentStatus: "APPROVED" },
    });
    const agency = await db.agency.create({ data: { name: `Archive Agency ${stamp}` } });
    let agencyObjectKey = "";
    try {
      await db.agencyMembership.create({ data: { agencyId: agency.id, userId: tempUser.id, role: "OWNER" } });
      await db.chatSession.create({
        data: {
          id: sessionId,
          userId: tempUser.id,
          assistant: "AGENT",
          title: "Agency archive ownership",
          messages: { create: [{ role: "USER", content: "Agency-owned archive message." }] },
        },
      });
      const archived = await archiveChatSession({ sessionId });
      agencyObjectKey = archived.objectKey;
      expect(archived.ownerType).toBe("AGENCY");
      expect(archived.tenantId).toBe(agency.id);
      expect(archived.objectKey.startsWith(`${encodeURIComponent(agency.id)}/agent/`)).toBe(true);
      const row = await db.chatArchive.findUnique({ where: { id: archived.archiveId } });
      expect(row?.tenantId).toBe(agency.id);
      const payload = await restoreChatArchive(archived.archiveId);
      expect(payload.ownerType).toBe("AGENCY");
      expect(payload.tenantId).toBe(agency.id);
      expect(JSON.stringify(payload)).toContain("Agency-owned archive message.");
    } finally {
      if (agencyObjectKey) await deleteR2Object(agencyObjectKey).catch(() => undefined);
      await db.chatArchive.deleteMany({ where: { sessionId } });
      await db.chatSession.deleteMany({ where: { id: sessionId } });
      await db.agencyMembership.deleteMany({ where: { userId: tempUser.id } });
      await db.agency.deleteMany({ where: { id: agency.id } });
      await db.user.deleteMany({ where: { id: tempUser.id } });
    }
  });
});
