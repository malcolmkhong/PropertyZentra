/**
 * [INPUT]: depends on local Next server, real Better Auth agent/member users, real consent/memory rows, rendered HomeSearchMemoryForm and ChatScroll memory chip/notice
 * [OUTPUT]: proves role-scoped memory tabs, agency proposal confirmation with audit rows, agent/agency chat badges, reply chip owned-fact resolution with removed rows and gold shimmer, and session-scoped activity notice API
 * [POS]: real user-flow test for memory update UI and activity boundaries
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import type { ChatMessage } from "@/components/chat/chat-types";
import { ChatScroll } from "@/components/chat/chat-scroll";
import { DockProvider } from "@/components/chat/dock-context";
import { MemoryChip } from "@/components/chat/memory-chip";
import { withMemoryNotice } from "@/components/chat/memory-notice";
import { HomeSearchMemoryForm } from "@/components/memory/home-search-memory-form";
import { dockContextStub } from "../../genui/fixtures/render-context";
import { connectLocalApp, installAppFetch, restoreAppFetch, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now();
const WAIT = { timeout: 20_000, interval: 250 };
const AGENCY = `Memory UI Agency ${STAMP}`;
const AGENT_EMAIL = `memory-ui-agent-${STAMP}@gmail.com`;
const MEMBER_EMAIL = `memory-ui-member-${STAMP}@gmail.com`;

let server: LocalApp;
let agentId = "";
let agencyId = "";
let agentCookie = "";
let memberId = "";
let memberCookie = "";

async function setMemoryConsent(userId: string, active: boolean) {
  const { setConsent } = await import("@/features/consent");
  await setConsent(userId, "AI_MEMORY", active, "2026-12-22", "flow-test");
}

beforeAll(async () => {
  server = await connectLocalApp();

  const agent = await signUpWithPassword({ origin: server.origin, name: "Memory UI Agent", email: AGENT_EMAIL, password: PASSWORD });
  agentId = agent.userId;
  await db.user.update({ where: { id: agentId }, data: { role: "AGENT", agentStatus: "APPROVED", status: "ACTIVE", agency: AGENCY } });
  const agency = await db.agency.upsert({
    where: { name: AGENCY },
    create: { name: AGENCY, memorySharingEnabled: true },
    update: { memorySharingEnabled: true },
    select: { id: true },
  });
  agencyId = agency.id;
  await db.agencyMembership.create({ data: { agencyId: agency.id, userId: agentId, role: "MEMBER", canShareMemory: true } });
  agentCookie = await signInWithPassword(AGENT_EMAIL, PASSWORD);
  await setMemoryConsent(agentId, true);

  const member = await signUpWithPassword({ origin: server.origin, name: "Memory UI Member", email: MEMBER_EMAIL, password: PASSWORD });
  memberId = member.userId;
  await db.user.update({ where: { id: memberId }, data: { role: "USER", status: "ACTIVE" } });
  memberCookie = await signInWithPassword(MEMBER_EMAIL, PASSWORD);
  await setMemoryConsent(memberId, true);
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  for (const userId of [agentId, memberId].filter(Boolean)) {
    const sessions = await db.chatSession.findMany({ where: { userId }, select: { id: true } }).catch(() => []);
    const sessionIds = sessions.map((session) => session.id);
    await db.chatMessage.deleteMany({ where: { sessionId: { in: sessionIds } } }).catch(() => undefined);
    await db.chatSession.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.aiMemoryEvent.deleteMany({ where: { OR: [{ actorId: userId }, { scopeId: userId }] } }).catch(() => undefined);
    await db.aiMemory.deleteMany({ where: { scopeId: userId } }).catch(() => undefined);
    await db.aiDataConsent.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.session.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
  }
  await db.aiMemoryEvent.deleteMany({ where: { scopeId: agencyId } }).catch(() => undefined);
  await db.aiMemory.deleteMany({ where: { scopeId: agencyId } }).catch(() => undefined);
  await db.agencyMemoryAudit.deleteMany({ where: { agencyId } }).catch(() => undefined);
  await db.agency.deleteMany({ where: { name: AGENCY } }).catch(() => undefined);
  await db.$disconnect();
});

function scrollMessages(messages: ChatMessage[], role: "USER" | "AGENT" = "USER") {
  return (
    <DockProvider value={dockContextStub("en", role)}>
      <ChatScroll messages={messages} liveTurn={null} waitingForReply={false} stopping={false} newestId={null} outcomes={new Map()} greeting="Looking for a home?" starters={[]} onSuggestion={() => {}} />
    </DockProvider>
  );
}

describe("memory UI transparency flows", () => {
  test("agent memory screen shows role-scoped tabs, agency proposal flow, audit rows and agency-shared indicator", async () => {
    installAppFetch({ origin: server.origin, cookie: agentCookie });
    const view = render(<HomeSearchMemoryForm />);
    await waitFor(() => expect(view.getByRole("tab", { name: "Home search" })).toBeTruthy(), WAIT);
    expect(view.getByRole("tab", { name: "Agent private" })).toBeTruthy();
    expect(view.getByRole("tab", { name: "Agency shared" })).toBeTruthy();
    expect(view.queryByRole("tab", { name: "Admin personal" })).toBeNull();

    await userEvent.click(view.getByRole("tab", { name: "Agency shared" }));
    await waitFor(() => expect(view.getByText("Visible to agents in your agency. Changes affect teammates.")).toBeTruthy(), WAIT);
    expect(view.getByText("Propose agency memory · Agency shared")).toBeTruthy();
    expect(view.getByText("Proposals wait for confirmation before teammates or assistants can use them.")).toBeTruthy();
    await userEvent.type(view.getByPlaceholderText("e.g. preferred_area"), "agency.office_hours");
    await userEvent.type(view.getByPlaceholderText("What should the assistant remember?"), "Mon-Fri 9am-6pm");
    const propose = view.getByText("Propose").closest("button");
    expect(propose).toBeTruthy();
    await userEvent.click(propose!);

    await waitFor(async () => {
      const row = await db.aiMemory.findFirst({ where: { scopeType: "AGENCY", scopeId: agencyId, namespace: "AGENCY_WORK", key: "agency.office_hours" } });
      expect(row?.status).toBe("draft");
      expect(JSON.parse(row?.value ?? '""')).toBe("Mon-Fri 9am-6pm");
      const audit = await db.agencyMemoryAudit.findFirst({ where: { agencyId, userId: agentId, action: "proposed", key: "agency.office_hours" } });
      expect(audit).toBeTruthy();
    }, WAIT);
    await waitFor(() => expect(view.getByText("Agency proposal")).toBeTruthy(), WAIT);
    expect(view.getByText("Mon-Fri 9am-6pm")).toBeTruthy();

    const confirm = view.getByText("Confirm & share").closest("button");
    expect(confirm).toBeTruthy();
    await userEvent.click(confirm!);
    await waitFor(async () => {
      const row = await db.aiMemory.findFirst({ where: { scopeType: "AGENCY", scopeId: agencyId, namespace: "AGENCY_WORK", key: "agency.office_hours" } });
      expect(row?.status).toBe("active");
      const audit = await db.agencyMemoryAudit.findFirst({ where: { agencyId, userId: agentId, action: "confirmed", key: "agency.office_hours" } });
      expect(audit).toBeTruthy();
    }, WAIT);
    await waitFor(() => expect(view.getAllByText("Agency shared").length).toBeGreaterThan(0), WAIT);
    cleanup();
  }, 60_000);

  test("agent reply chip shows agent-memory and agency-shared badges", async () => {
    const agentView = render(
      <DockProvider value={dockContextStub("en", "AGENT")}>
        <MemoryChip memory={{ used: [{ id: "private-id", layer: "relevant", source: "private" }] }} actorRole="AGENT" />
      </DockProvider>,
    );
    expect(agentView.getByText("Agent memory · 1")).toBeTruthy();
    cleanup();
    const agencyView = render(
      <DockProvider value={dockContextStub("en", "AGENT")}>
        <MemoryChip memory={{ used: [{ id: "agency-id", layer: "relevant", source: "agency" }] }} actorRole="AGENT" />
      </DockProvider>,
    );
    expect(agencyView.getByText("Agency shared · 1")).toBeTruthy();
    cleanup();
  }, 30_000);

  test("reply memory chip shows owned fact details, removed facts and champagne-gold shimmer", async () => {
    installAppFetch({ origin: server.origin, cookie: memberCookie });
    const { commitMemory } = await import("@/features/memory");
    const { resolveChatMemoryScope } = await import("@/lib/ai/chat-memory-context");
    const scope = resolveChatMemoryScope({ assistant: "MEMBER", account: { id: memberId, role: "USER" }, sessionId: "memory-chip-flow" })!;
    const fact = await commitMemory({ scope, key: "home_search.budget", value: "RM 700,000", category: "preference", confidence: 0.9, actorId: memberId });
    const message: ChatMessage = {
      id: "reply-with-memory",
      role: "ASSISTANT",
      content: "Your saved budget fits this search.",
      createdAt: new Date().toISOString(),
      meta: {
        memory: {
          used: [
            { id: fact.id, layer: "core", source: "private" },
            { id: "removed-fact-id", layer: "relevant", source: "private" },
          ],
          totalTokens: 24,
        },
      },
    };
    const view = render(scrollMessages([message]));
    const chip = await waitFor(() => view.getByRole("button", { name: "2 saved memories used in this answer" }), WAIT);
    const label = view.getByText("Memory used · 2");
    expect(label.className).toContain("memory-chip-shimmer");
    expect(view.getByText("Memory used · 2")).toBeTruthy();

    await userEvent.click(chip);
    await waitFor(() => expect(view.getByText("Used in this answer")).toBeTruthy(), WAIT);
    await waitFor(() => expect(view.getByText("RM 700,000")).toBeTruthy(), WAIT);
    expect(view.getByText("home_search.budget")).toBeTruthy();
    expect(view.getByText("Pinned")).toBeTruthy();
    expect(view.getByText("Relevant")).toBeTruthy();
    expect(view.getByText("Memory removed")).toBeTruthy();
    const link = view.getByRole("link", { name: "Review memory" });
    expect(link.getAttribute("href")).toBe("/account/home-search");
    cleanup();
  }, 60_000);

  test("memory activity endpoint returns ids/count only and the dock renders a quiet review notice", async () => {
    installAppFetch({ origin: server.origin, cookie: memberCookie });
    const { proposeMemory } = await import("@/features/memory");
    const { resolveChatMemoryScope } = await import("@/lib/ai/chat-memory-context");
    const scope = resolveChatMemoryScope({ assistant: "MEMBER", account: { id: memberId, role: "USER" }, sessionId: "memory-activity-flow" })!;
    const session = await db.chatSession.create({ data: { userId: memberId, assistant: "MEMBER", title: "Memory activity" } });
    const draft = await proposeMemory({ scope, key: "home_search.deal_breaker", value: "near LRT", category: "preference", confidence: 0.5, actorId: memberId, chatSessionId: session.id });
    try {
      const activity = await fetch(`${server.origin}/api/account/memory/activity?sessionId=${session.id}`, {
        headers: { Cookie: memberCookie, Origin: server.origin },
      });
      expect(activity.status).toBe(200);
      const body = (await activity.json()) as { drafts?: Array<{ id?: string; key?: string }>; count?: number };
      expect(body.count).toBe(1);
      expect(body.drafts?.[0]?.id).toBe(draft.id);
      expect(body.drafts?.[0]?.key).toBe("home_search.deal_breaker");
      expect(JSON.stringify(body)).not.toContain("near LRT");

      const foreign = await fetch(`${server.origin}/api/account/memory/activity?sessionId=${session.id}`, {
        headers: { Cookie: server.cookie, Origin: server.origin },
      });
      expect(foreign.status).toBe(404);

      await setMemoryConsent(memberId, false);
      const withdrawn = await fetch(`${server.origin}/api/account/memory/activity?sessionId=${session.id}`, {
        headers: { Cookie: memberCookie, Origin: server.origin },
      });
      expect(withdrawn.status).toBe(200);
      expect(((await withdrawn.json()) as { count?: number }).count).toBe(0);
      await setMemoryConsent(memberId, true);

      const noticeMessages = withMemoryNotice([], session.id, 2);
      expect(noticeMessages[0]?.meta?.notice).toBe("memory_suggestion");
      expect(noticeMessages[0]?.meta?.memoryDraftCount).toBe(2);
      expect(withMemoryNotice(noticeMessages, session.id, 0)).toEqual([]);
      const view = render(scrollMessages(noticeMessages));
      expect(view.baseElement.textContent).toContain("2 memory suggestions ready");
      const link = view.getByRole("link", { name: "Review memory" });
      expect(link.getAttribute("href")).toBe("/account/home-search");
      cleanup();
    } finally {
      await db.aiMemory.deleteMany({ where: { scopeId: memberId } });
      await db.aiMemoryEvent.deleteMany({ where: { scopeId: memberId } });
    }
  }, 60_000);
});
