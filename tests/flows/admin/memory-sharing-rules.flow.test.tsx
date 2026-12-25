/**
 * [INPUT]: depends on local Next server, real Better Auth admin/agent users, real agency/membership rows and rendered AgencySharingRules
 * [OUTPUT]: proves admin agency sharing rules API/UI toggle agency sharing, grant per-agent proposal permission, assign membership and write audit rows
 * [POS]: real user-flow test for the admin agency memory sharing rules screen
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import { AgencySharingRules } from "@/app/(admin)/admin/data/memory/_components/agency-sharing-rules";
import { connectLocalApp, installAppFetch, restoreAppFetch, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now();
const WAIT = { timeout: 20_000, interval: 250 };
const ADMIN_EMAIL = `sharing-admin-${STAMP}@gmail.com`;
const AGENT_EMAIL = `sharing-agent-${STAMP}@gmail.com`;
const UNASSIGNED_EMAIL = `sharing-unassigned-${STAMP}@gmail.com`;
const AGENCY = `Sharing Rules Agency ${STAMP}`;

let server: LocalApp;
let adminId = "";
let adminCookie = "";
let agentId = "";
let unassignedId = "";
let agencyId = "";

beforeAll(async () => {
  server = await connectLocalApp();
  installAppFetch({ origin: server.origin, cookie: "" });

  const admin = await signUpWithPassword({ origin: server.origin, name: "Sharing Admin", email: ADMIN_EMAIL, password: PASSWORD });
  adminId = admin.userId;
  await db.user.update({ where: { id: adminId }, data: { role: "ADMIN", status: "ACTIVE" } });
  adminCookie = await signInWithPassword(ADMIN_EMAIL, PASSWORD);

  const agent = await signUpWithPassword({ origin: server.origin, name: "Sharing Agent", email: AGENT_EMAIL, password: PASSWORD });
  agentId = agent.userId;
  await db.user.update({ where: { id: agentId }, data: { role: "AGENT", agentStatus: "APPROVED", status: "ACTIVE", agency: AGENCY } });

  const unassigned = await signUpWithPassword({ origin: server.origin, name: "Unassigned Agent", email: UNASSIGNED_EMAIL, password: PASSWORD });
  unassignedId = unassigned.userId;
  await db.user.update({ where: { id: unassignedId }, data: { role: "AGENT", agentStatus: "APPROVED", status: "ACTIVE", agency: null } });

  const agency = await db.agency.create({ data: { name: AGENCY, memorySharingEnabled: false }, select: { id: true } });
  agencyId = agency.id;
  await db.agencyMembership.create({ data: { agencyId, userId: agentId, role: "MEMBER", canShareMemory: false } });
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  if (agencyId) {
    await db.agencyMemoryAudit.deleteMany({ where: { agencyId } }).catch(() => undefined);
    await db.agency.deleteMany({ where: { id: agencyId } }).catch(() => undefined);
  }
  await db.systemLog.deleteMany({ where: { action: "memory_sharing_rule_update", message: { contains: AGENCY } } }).catch(() => undefined);
  await db.systemLog.deleteMany({ where: { action: "memory_sharing_rule_update", message: { contains: unassignedId } } }).catch(() => undefined);
  for (const userId of [adminId, agentId, unassignedId].filter(Boolean)) {
    await db.session.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.aiDataConsent.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

function adminHeaders(): HeadersInit {
  return { Cookie: adminCookie, "Content-Type": "application/json" };
}

describe("admin agency memory sharing rules", () => {
  test("member callers are refused and admin can read rules", async () => {
    const anonymous = await fetch(`${server.origin}/api/admin/data/memory/sharing-rules`);
    expect(anonymous.status).toBe(401);
    const member = await fetch(`${server.origin}/api/admin/data/memory/sharing-rules`, {
      headers: { Cookie: server.cookie },
    });
    expect(member.status).toBe(403);

    const response = await fetch(`${server.origin}/api/admin/data/memory/sharing-rules`, { headers: adminHeaders() });
    expect(response.status).toBe(200);
    const body = await response.json() as {
      agencies?: Array<{ id: string; name: string; memorySharingEnabled: boolean; members: Array<{ userId: string; canShareMemory: boolean }> }>;
      unassignedAgents?: Array<{ id: string }>;
    };
    const agency = body.agencies?.find((item) => item.id === agencyId);
    expect(agency?.memorySharingEnabled).toBe(false);
    expect(agency?.members.find((member) => member.userId === agentId)?.canShareMemory).toBe(false);
    expect(body.unassignedAgents?.some((item) => item.id === unassignedId)).toBe(true);
  });

  test("admin UI toggles sharing and grants member permission with audit rows", async () => {
    installAppFetch({ origin: server.origin, cookie: adminCookie });
    const view = render(<AgencySharingRules />);
    const card = () => {
      const node = view.getByText(AGENCY).closest("div.rounded-md.border.bg-background");
      if (!node) throw new Error("agency card not found");
      return node as HTMLElement;
    };
    await waitFor(() => expect(view.getByText(AGENCY)).toBeTruthy(), WAIT);
    expect(within(card()).getByText("Sharing off")).toBeTruthy();
    expect(within(card()).getByText("Read only")).toBeTruthy();
    await userEvent.type(view.getByLabelText("Sharing rule audit reason"), "R8 rollout");
    await userEvent.click(within(card()).getByRole("button", { name: "Grant permission" }));
    await waitFor(async () => {
      const membership = await db.agencyMembership.findUnique({ where: { userId: agentId } });
      expect(membership?.canShareMemory).toBe(true);
      const log = await db.systemLog.findFirst({ where: { action: "memory_sharing_rule_update", message: { contains: agentId } } });
      expect(log?.meta).toContain("R8 rollout");
    }, WAIT);
    await waitFor(() => expect(within(card()).getByText("Can propose")).toBeTruthy(), WAIT);

    await userEvent.click(within(card()).getByRole("button", { name: "Enable sharing" }));
    await waitFor(async () => {
      const agency = await db.agency.findUnique({ where: { id: agencyId } });
      expect(agency?.memorySharingEnabled).toBe(true);
      const log = await db.systemLog.findFirst({ where: { action: "memory_sharing_rule_update", message: { contains: agencyId } } });
      expect(log?.meta).toContain("R8 rollout");
    }, WAIT);
    await waitFor(() => expect(within(card()).getByText("Sharing enabled")).toBeTruthy(), WAIT);
    cleanup();
  }, 60_000);

  test("admin assigns an unassigned approved agent through the API", async () => {
    const response = await fetch(`${server.origin}/api/admin/data/memory/sharing-rules`, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ action: "assignMember", userId: unassignedId, agencyName: AGENCY, canShareMemory: false, reason: "Assign agent" }),
    });
    expect(response.status).toBe(200);
    const membership = await db.agencyMembership.findUnique({ where: { userId: unassignedId } });
    expect(membership?.agencyId).toBe(agencyId);
    expect(membership?.canShareMemory).toBe(false);
    const log = await db.systemLog.findFirst({ where: { action: "memory_sharing_rule_update", message: { contains: unassignedId } } });
    expect(log).toBeTruthy();
  });
});
