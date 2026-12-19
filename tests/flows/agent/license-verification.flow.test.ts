/**
 * [INPUT]: depends on the local Next server, real Better Auth sessions, Prisma DB, and the test LPEPH BIS fixture
 * [OUTPUT]: proves the one-form LPEPH verification flow from user submission through profile fetch, gate, reset, admin recheck, and directory visibility
 * [POS]: real agent workflow test for the LPEPH verification plan
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { LPEPH_FIXTURE } from "../../support/lpeph-bis-fixture";
import { connectLocalApp, signInWithPassword, signUpWithPassword, testClientIp, type LocalApp } from "../../support/app-client";

const TEST_PASSWORD = "LpephTestPass123!";
const STAMP = Date.now();
const EMAILS = {
  negotiator: `agent-lpeph-neg-${STAMP}@gmail.com`,
  member: `agent-lpeph-member-${STAMP}@gmail.com`,
  firm: `agent-lpeph-firm-${STAMP}@gmail.com`,
  wrong: `agent-lpeph-wrong-${STAMP}@gmail.com`,
  admin: `agent-lpeph-admin-${STAMP}@gmail.com`,
};

let server: LocalApp;
const users: Record<string, { id: string; cookie: string }> = {};

function headers(cookie: string): HeadersInit {
  return { Cookie: cookie, "Content-Type": "application/json", Origin: server.origin };
}

async function createAccount(key: keyof typeof EMAILS, name: string): Promise<{ id: string; cookie: string }> {
  const email = EMAILS[key];
  const { userId } = await signUpWithPassword({ origin: server.origin, name, email, password: TEST_PASSWORD });
  await db.user.update({ where: { id: userId }, data: { status: "ACTIVE" } });
  const cookie = await signInWithPassword(email, TEST_PASSWORD);
  return { id: userId, cookie };
}

async function verify(cookie: string, category: "FIRM" | "MEMBER" | "NEGOTIATOR", registrationNumber: string) {
  const response = await fetch(`${server.origin}/api/agent/license-verification`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({ category, registrationNumber }),
  });
  const body = (await response.json()) as {
    result?: {
      status: string;
      category: string;
      registrationNumber: string;
      verifiedName: string | null;
      verifiedFirm: string | null;
      verifiedFirmNo: string | null;
      verifiedAt: string | null;
      expiresAt: string | null;
      photoUrl: string | null;
      reason: string | null;
    };
    error?: string;
  };
  expect(response.status).toBe(200);
  if (!body.result) throw new Error(body.error ?? "verification response missing result");
  return body.result;
}

beforeAll(async () => {
  server = await connectLocalApp();
  users.negotiator = await createAccount("negotiator", LPEPH_FIXTURE.negotiator.name);
  users.member = await createAccount("member", LPEPH_FIXTURE.member.name);
  users.firm = await createAccount("firm", "Firm Owner");
  users.wrong = await createAccount("wrong", LPEPH_FIXTURE.inactiveNegotiator.name);
  users.admin = await createAccount("admin", "LPEPH Test Admin");
  await db.user.update({ where: { id: users.admin.id }, data: { role: "ADMIN" } });
}, 240_000);

afterAll(async () => {
  const ids = Object.values(users).map((user) => user.id).filter(Boolean);
  if (ids.length) {
    await db.session.deleteMany({ where: { userId: { in: ids } } });
    await db.account.deleteMany({ where: { userId: { in: ids } } });
    await db.aiDataConsent.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
  await db.$disconnect();
});

describe("LPEPH verification workflow", () => {
  test("negotiator flow fetches the profile, unlocks gated agent APIs, resets on agency change, and allows admin recheck", async () => {
    const user = users.negotiator;
    const result = await verify(user.cookie, "NEGOTIATOR", "90001");
    expect(result.status).toBe("VERIFIED");
    expect(result.verifiedName).toBe(LPEPH_FIXTURE.negotiator.name);
    expect(result.verifiedFirm).toBe(LPEPH_FIXTURE.negotiator.firm);
    expect(result.verifiedFirmNo).toBe(LPEPH_FIXTURE.negotiator.firmNo);
    expect(result.registrationNumber).toBe(LPEPH_FIXTURE.negotiator.registrationNumber);
    expect(result.photoUrl).toBeNull();
    expect(new Date(result.expiresAt ?? 0).getUTCFullYear()).toBe(LPEPH_FIXTURE.negotiator.expiryYear);

    const stored = await db.user.findUnique({
      where: { id: user.id },
      select: {
        license: true, agency: true, licenseVerificationStatus: true, licenseVerificationCategory: true,
        licenseVerifiedName: true, licenseVerifiedFirm: true, licenseVerifiedFirmNo: true,
        licenseVerifiedAt: true, licenseVerificationExpiresAt: true, licenseVerifiedPhotoUrl: true,
      },
    });
    expect(stored?.license).toBe(LPEPH_FIXTURE.negotiator.registrationNumber);
    expect(stored?.agency).toBe(LPEPH_FIXTURE.negotiator.firm);
    expect(stored?.licenseVerificationStatus).toBe("VERIFIED");
    expect(stored?.licenseVerificationCategory).toBe("NEGOTIATOR");
    expect(stored?.licenseVerifiedName).toBe(LPEPH_FIXTURE.negotiator.name);
    expect(stored?.licenseVerifiedFirm).toBe(LPEPH_FIXTURE.negotiator.firm);
    expect(stored?.licenseVerifiedFirmNo).toBe(LPEPH_FIXTURE.negotiator.firmNo);
    expect(stored?.licenseVerifiedAt).toBeTruthy();
    expect(stored?.licenseVerificationExpiresAt).toBeTruthy();
    expect(stored?.licenseVerifiedPhotoUrl).toBeNull();

    const audit = await db.systemLog.findFirst({ where: { action: "license_verification", meta: { contains: user.id } } });
    expect(audit).toBeTruthy();

    const apply = await fetch(`${server.origin}/api/agent/apply`, {
      method: "POST",
      headers: headers(user.cookie),
      body: JSON.stringify({ phone: "+60123456789", bio: "Verified test agent" }),
    });
    expect(apply.status).toBe(201);
    const applied = await db.user.findUnique({ where: { id: user.id }, select: { agentStatus: true, agency: true, license: true } });
    expect(applied?.agentStatus).toBe("PENDING");
    expect(applied?.agency).toBe(LPEPH_FIXTURE.negotiator.firm);
    expect(applied?.license).toBe(LPEPH_FIXTURE.negotiator.registrationNumber);

    await db.user.update({ where: { id: user.id }, data: { role: "AGENT", agentStatus: "APPROVED" } });
    const allowed = await fetch(`${server.origin}/api/agent/leads`, { headers: headers(user.cookie) });
    expect(allowed.status).toBe(200);

    const edit = await fetch(`${server.origin}/api/agent/profile`, {
      method: "PUT",
      headers: headers(user.cookie),
      body: JSON.stringify({ name: LPEPH_FIXTURE.negotiator.name, phone: "+60123456789", bio: "Changed", agency: "NEW AGENCY" }),
    });
    expect(edit.status).toBe(200);
    const reset = await db.user.findUnique({ where: { id: user.id }, select: { licenseVerificationStatus: true, licenseVerificationReason: true } });
    expect(reset?.licenseVerificationStatus).toBe("UNVERIFIED");
    expect(reset?.licenseVerificationReason).toContain("re-verify");

    const blocked = await fetch(`${server.origin}/api/agent/leads`, { headers: headers(user.cookie) });
    expect(blocked.status).toBe(403);
    const blockedBody = (await blocked.json()) as { error?: string };
    expect(blockedBody.error).toContain("LPEPH verification required");

    const recheck = await fetch(`${server.origin}/api/admin/agents/${user.id}/verify-license`, {
      method: "POST",
      headers: headers(users.admin.cookie),
    });
    expect(recheck.status).toBe(200);
    const recheckBody = (await recheck.json()) as { result?: { status?: string } };
    expect(recheckBody.result?.status).toBe("VERIFIED");
    const adminAudit = await db.systemLog.findFirst({ where: { action: "license_verification_recheck", meta: { contains: user.id } } });
    expect(adminAudit).toBeTruthy();
  });

  test("member flow verifies profile data and controls public directory visibility", async () => {
    const user = users.member;
    await db.user.update({ where: { id: user.id }, data: { role: "AGENT", agentStatus: "APPROVED" } });

    const { loadAgentDirectory } = await import("@/app/(public)/agents/_components/agent-data");
    const before = await loadAgentDirectory();
    expect(before.profiles.some((profile) => profile.id === user.id)).toBe(false);

    const result = await verify(user.cookie, "MEMBER", "PEA9001");
    expect(result.status).toBe("VERIFIED");
    expect(result.verifiedName).toBe(LPEPH_FIXTURE.member.name);
    expect(result.verifiedFirm).toBe(LPEPH_FIXTURE.member.firm);
    expect(result.verifiedFirmNo).toBe(LPEPH_FIXTURE.member.firmNo);
    expect(result.expiresAt).toBeTruthy();

    const after = await loadAgentDirectory();
    const profile = after.profiles.find((entry) => entry.id === user.id);
    expect(profile).toBeTruthy();
    expect(profile?.verified).toBe(true);
    expect(profile?.agency).toBe(LPEPH_FIXTURE.member.firm);
    expect(profile?.verifiedAt).toBeTruthy();
  });

  test("firm flow verifies the firm record", async () => {
    await db.user.update({ where: { id: users.firm.id }, data: { agency: LPEPH_FIXTURE.firm.name } });
    const result = await verify(users.firm.cookie, "FIRM", "E39999");
    expect(result.status).toBe("VERIFIED");
    expect(result.verifiedName).toBe(LPEPH_FIXTURE.firm.name);
    expect(result.verifiedFirm).toBe(LPEPH_FIXTURE.firm.name);
    expect(result.verifiedFirmNo).toBe(LPEPH_FIXTURE.firm.registrationNumber);
  });

  test("rejected and error states stay blocked with clear reasons", async () => {
    const user = users.wrong;

    const inactive = await verify(user.cookie, "NEGOTIATOR", LPEPH_FIXTURE.inactiveNegotiator.registrationNumber);
    expect(inactive.status).toBe("REJECTED");
    expect(inactive.reason).toContain("not active");

    await db.user.update({ where: { id: user.id }, data: { name: "Wrong Name Person" } });
    const mismatch = await verify(user.cookie, "NEGOTIATOR", LPEPH_FIXTURE.negotiator.registrationNumber);
    expect(mismatch.status).toBe("REJECTED");
    expect(mismatch.reason).toContain("name differs");

    const unknown = await verify(user.cookie, "NEGOTIATOR", LPEPH_FIXTURE.unknown);
    expect(unknown.status).toBe("REJECTED");
    expect(unknown.reason).toContain("not found");

    const failing = await verify(user.cookie, "NEGOTIATOR", LPEPH_FIXTURE.failing);
    expect(failing.status).toBe("ERROR");
    expect(failing.reason).toContain("unavailable");

    const stored = await db.user.findUnique({ where: { id: user.id }, select: { licenseVerificationStatus: true, licenseVerifiedAt: true } });
    expect(stored?.licenseVerificationStatus).toBe("ERROR");
    expect(stored?.licenseVerifiedAt).toBeNull();

    await db.user.update({ where: { id: user.id }, data: { role: "AGENT", agentStatus: "APPROVED" } });
    const blocked = await fetch(`${server.origin}/api/agent/leads`, { headers: headers(user.cookie) });
    expect(blocked.status).toBe(403);
  });

  test("verification endpoints require a signed-in account and admin recheck requires admin", async () => {
    const anonymous = await fetch(`${server.origin}/api/agent/license-verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: server.origin, "X-Forwarded-For": testClientIp() },
      body: JSON.stringify({ category: "NEGOTIATOR", registrationNumber: "90001" }),
    });
    expect(anonymous.status).toBe(401);

    const memberRecheck = await fetch(`${server.origin}/api/admin/agents/${users.member.id}/verify-license`, {
      method: "POST",
      headers: headers(users.member.cookie),
    });
    expect(memberRecheck.status).toBe(403);
  });

  test("admin backfill verifies existing approved agents automatically", async () => {
    const user = users.wrong;
    await db.user.update({
      where: { id: user.id },
      data: {
        name: LPEPH_FIXTURE.negotiator.name,
        role: "AGENT",
        agentStatus: "APPROVED",
        license: LPEPH_FIXTURE.negotiator.registrationNumber,
        agency: LPEPH_FIXTURE.negotiator.firm,
        licenseVerificationStatus: "UNVERIFIED",
        licenseVerificationCategory: null,
        licenseVerificationReason: null,
        licenseVerifiedAt: null,
        licenseVerificationExpiresAt: null,
        licenseVerifiedName: null,
        licenseVerifiedFirm: null,
        licenseVerifiedFirmNo: null,
        licenseVerifiedPhotoUrl: null,
      },
    });
    const response = await fetch(`${server.origin}/api/admin/agents/backfill-license-verification`, {
      method: "POST",
      headers: headers(users.admin.cookie),
      body: JSON.stringify({ userIds: [user.id], limit: 1 }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { summary?: { checked?: number; verified?: number; results?: Array<{ status?: string }> } };
    expect(body.summary?.checked).toBe(1);
    expect(body.summary?.verified).toBe(1);
    expect(body.summary?.results?.[0]?.status).toBe("VERIFIED");

    const stored = await db.user.findUnique({
      where: { id: user.id },
      select: { licenseVerificationStatus: true, licenseVerificationCategory: true, licenseVerifiedName: true, agency: true },
    });
    expect(stored).toMatchObject({
      licenseVerificationStatus: "VERIFIED",
      licenseVerificationCategory: "NEGOTIATOR",
      licenseVerifiedName: LPEPH_FIXTURE.negotiator.name,
      agency: LPEPH_FIXTURE.negotiator.firm,
    });
  });
});
