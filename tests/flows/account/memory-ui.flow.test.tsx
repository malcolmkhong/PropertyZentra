/**
 * [INPUT]: depends on local Next server, real Better Auth agent/member users, real consent/memory rows, rendered HomeSearchMemoryForm and ChatScroll memory chip/notice
 * [OUTPUT]: proves role-scoped memory tabs, agency proposal confirmation with audit rows, agent/agency chat badges, reply chip owned-fact resolution with removed rows and gold shimmer, session-scoped activity notice Undo, context-panel memory tab edit/forget/chat-forget, capabilities memory status and dock-header badge
 * [POS]: real user-flow test for memory update UI, context panel controls and session memory boundaries
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import type { ChatMessage } from "@/components/chat/chat-types";
import { ChatScroll } from "@/components/chat/chat-scroll";
import { ContextPanel } from "@/components/chat/context-panel";
import { DockHeader } from "@/components/chat/dock-header";
import { CHAT_STRINGS } from "@/lib/chat/chat-i18n";
import { DockProvider } from "@/components/chat/dock-context";
import { MemoryChip } from "@/components/chat/memory-chip";
import { withMemoryNotice } from "@/components/chat/memory-notice";
import { HomeSearchMemoryForm } from "@/components/memory/home-search-memory-form";
import { dockContextStub } from "../../genui/fixtures/render-context";
import { connectLocalApp, installAppFetch, restoreAppFetch, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now();
const WAIT = { timeout: 20_000, interval: 250 };

/** Poll a DOM/DB condition outside RTL act so async mutation continuations can flush. */
async function until<T>(read: () => T | Promise<T>, ok: (value: T) => boolean, timeout = 20_000): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() - started >= timeout) throw new Error("Timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}
const AGENCY = `Memory UI Agency ${STAMP}`;
const AGENT_EMAIL = `memory-ui-agent-${STAMP}@gmail.com`;
const MEMBER_EMAIL = `memory-ui-member-${STAMP}@gmail.com`;

let server: LocalApp;
let agentId = "";
let agencyId = "";
let agentCookie = "";
let memberId = "";
let memberCookie = "";
const extraUserIds: string[] = [];

async function setMemoryConsent(userId: string, active: boolean) {
  const { setConsent } = await import("@/features/consent");
  await setConsent(userId, "AI_MEMORY", active, "2026-12-22", "flow-test");
}

/** Dedicated member for concurrent-safe context-panel and capability assertions. */
async function createMemoryUser(label: string): Promise<{ userId: string; cookie: string }> {
  const email = `memory-ui-${label}-${STAMP}@gmail.com`;
  const user = await signUpWithPassword({ origin: server.origin, name: `Memory UI ${label}`, email, password: PASSWORD });
  extraUserIds.push(user.userId);
  await db.user.update({ where: { id: user.userId }, data: { role: "USER", status: "ACTIVE" } });
  const cookie = await signInWithPassword(email, PASSWORD);
  await setMemoryConsent(user.userId, true);
  return { userId: user.userId, cookie };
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
  for (const userId of [agentId, memberId, ...extraUserIds].filter(Boolean)) {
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

function scrollMessages(messages: ChatMessage[], role: "USER" | "AGENT" = "USER", onUndoMemoryNotice?: (sessionId: string) => void | Promise<void>) {
  return (
    <DockProvider value={dockContextStub("en", role)}>
      <ChatScroll messages={messages} liveTurn={null} waitingForReply={false} stopping={false} newestId={null} outcomes={new Map()} greeting="Looking for a home?" starters={[]} onSuggestion={() => {}} onUndoMemoryNotice={onUndoMemoryNotice} />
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
      let undoInFlight: Promise<void> | null = null;
      const undoNotice = (id: string) => {
        undoInFlight = (async () => {
          const response = await fetch("/api/account/memory/activity", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: id }),
          });
          expect(response.status).toBe(200);
        })();
        return undoInFlight;
      };
      const view = render(scrollMessages(noticeMessages, "USER", undoNotice));
      expect(view.baseElement.textContent).toContain("2 memory suggestions ready");
      const link = view.getByRole("link", { name: "Review memory" });
      expect(link.getAttribute("href")).toBe("/account/home-search");
      await userEvent.click(view.getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(undoInFlight).not.toBeNull(), WAIT);
      await undoInFlight;
      await waitFor(async () => {
        const row = await db.aiMemory.findUnique({ where: { id: draft.id } });
        expect(row?.status).toBe("deleted");
      }, WAIT);
      cleanup();
    } finally {
      await db.aiMemory.deleteMany({ where: { scopeId: memberId } });
      await db.aiMemoryEvent.deleteMany({ where: { scopeId: memberId } });
    }
  }, 60_000);

  test("context panel memory tab loads active facts, edits, forgets one fact and forgets chat-derived facts", async () => {
    const { userId, cookie } = await createMemoryUser("context");
    installAppFetch({ origin: server.origin, cookie });
    const { commitMemory, proposeMemory } = await import("@/features/memory");
    const { resolveChatMemoryScope } = await import("@/lib/ai/chat-memory-context");
    const scope = resolveChatMemoryScope({ assistant: "MEMBER", account: { id: userId, role: "USER" }, sessionId: "context-memory-flow" })!;
    const session = await db.chatSession.create({ data: { userId, assistant: "MEMBER", title: "Context memory" } });
    const otherSession = await db.chatSession.create({ data: { userId, assistant: "MEMBER", title: "Other chat" } });
    const chatFact = await commitMemory({ scope, key: "home_search.context_budget", value: "RM 650,000", category: "preference", confidence: 0.9, actorId: userId });
    const otherFact = await commitMemory({ scope, key: "home_search.context_area", value: "Puchong", category: "preference", confidence: 0.8, actorId: userId });
    await db.aiMemory.update({ where: { id: chatFact.id }, data: { sourceChatId: session.id } });
    await db.aiMemory.update({ where: { id: otherFact.id }, data: { sourceChatId: otherSession.id } });
    const draft = await proposeMemory({ scope, key: "home_search.context_draft", value: "near LRT", category: "preference", confidence: 0.5, actorId: userId, chatSessionId: session.id });
    try {
      const read = await fetch(`${server.origin}/api/account/memory/session?sessionId=${session.id}`, { headers: { Cookie: cookie, Origin: server.origin } });
      expect(read.status).toBe(200);
      const payload = (await read.json()) as { enabled?: boolean; facts?: Array<{ id: string; key: string }>; forgetChatCount?: number };
      expect(payload.enabled).toBe(true);
      expect(payload.facts?.map((fact) => fact.key).sort()).toEqual(["home_search.context_area", "home_search.context_budget"]);
      expect(payload.forgetChatCount).toBe(2);
      expect(payload.facts?.some((fact) => fact.id === draft.id)).toBe(false);

      const foreign = await fetch(`${server.origin}/api/account/memory/session?sessionId=${session.id}`, { headers: { Cookie: server.cookie, Origin: server.origin } });
      expect(foreign.status).toBe(404);
      const foreignForget = await fetch(`${server.origin}/api/account/memory/session?sessionId=${session.id}`, { method: "DELETE", headers: { Cookie: server.cookie, Origin: server.origin } });
      expect(foreignForget.status).toBe(404);

      await setMemoryConsent(userId, false);
      const withdrawn = await fetch(`${server.origin}/api/account/memory/session?sessionId=${session.id}`, { headers: { Cookie: cookie, Origin: server.origin } });
      const withdrawnBody = (await withdrawn.json()) as { enabled?: boolean; facts?: unknown[]; forgetChatCount?: number; canWriteAgency?: boolean };
      expect(withdrawnBody).toEqual({ enabled: false, facts: [], forgetChatCount: 0, canWriteAgency: false });
      await setMemoryConsent(userId, true);

      let memoryChanged = 0;
      const view = render(<ContextPanel sessionId={session.id} language="en" open tab="memory" onMemoryChanged={() => { memoryChanged += 1; }} />);
      await waitFor(() => expect(view.getByText("RM 650,000")).toBeTruthy(), WAIT);
      expect(view.getByText("Puchong")).toBeTruthy();
      expect(view.queryByText("near LRT")).toBeNull();
      expect(view.getByRole("button", { name: /Forget what you told me in this chat/ })).toBeTruthy();

      const budgetRow = view.getByText("RM 650,000").closest("li")!;
      await userEvent.click(within(budgetRow).getByRole("button", { name: /Edit/ }));
      const input = view.getByLabelText("Edit memory value");
      await userEvent.clear(input);
      await userEvent.type(input, "RM 700,000");
      await userEvent.click(view.getByRole("button", { name: /Save/ }));
      await until(
        async () => JSON.parse((await db.aiMemory.findUnique({ where: { id: chatFact.id } }))?.value ?? '""') as unknown,
        (value) => value === "RM 700,000",
      );
      await until(() => view.queryByText("RM 700,000"), (node) => node !== null);

      const areaRow = view.getByText("Puchong").closest("li")!;
      await userEvent.click(within(areaRow).getByRole("button", { name: /Forget/ }));
      await until(
        async () => (await db.aiMemory.findUnique({ where: { id: otherFact.id } }))?.status,
        (status) => status === "deleted",
      );
      await until(() => view.queryByText("Puchong"), (node) => node === null);

      await userEvent.click(view.getByRole("button", { name: /Forget what you told me in this chat/ }));
      await until(
        async () => {
          const [chatRow, draftRow, otherRow] = await Promise.all([
            db.aiMemory.findUnique({ where: { id: chatFact.id } }),
            db.aiMemory.findUnique({ where: { id: draft.id } }),
            db.aiMemory.findUnique({ where: { id: otherFact.id } }),
          ]);
          return [chatRow?.status, draftRow?.status, otherRow?.status];
        },
        (statuses) => statuses.every((status) => status === "deleted"),
      );
      await until(
        () => (view.getByRole("button", { name: /Forget what you told me in this chat/ }) as HTMLButtonElement).disabled,
        (disabled) => disabled,
      );
      await until(() => memoryChanged, (count) => count >= 3);
      cleanup();
    } finally {
      await db.aiMemory.deleteMany({ where: { id: { in: [chatFact.id, otherFact.id, draft.id] } } });
      await db.aiMemoryEvent.deleteMany({ where: { scopeId: userId, key: { in: ["home_search.context_budget", "home_search.context_area", "home_search.context_draft"] } } });
    }
  }, 90_000);

  test("capabilities expose memory status and dock header memory badge reflects on/off and opens context", async () => {
    const { userId, cookie } = await createMemoryUser("capability");
    installAppFetch({ origin: server.origin, cookie });
    const { commitMemory } = await import("@/features/memory");
    const { resolveChatMemoryScope } = await import("@/lib/ai/chat-memory-context");
    const scope = resolveChatMemoryScope({ assistant: "MEMBER", account: { id: userId, role: "USER" }, sessionId: "capability-memory-flow" })!;
    const fact = await commitMemory({ scope, key: "home_search.context_bedrooms", value: "3", category: "preference", confidence: 0.8, actorId: userId });
    try {
      const response = await fetch(`${server.origin}/api/ai/chat/capabilities?assistant=member`, { headers: { Cookie: cookie, Origin: server.origin } });
      expect(response.status).toBe(200);
      const body = (await response.json()) as { memory?: { enabled?: boolean; activeCount?: number } };
      expect(body.memory?.enabled).toBe(true);
      expect(body.memory?.activeCount).toBeGreaterThanOrEqual(1);

      await setMemoryConsent(userId, false);
      const off = await fetch(`${server.origin}/api/ai/chat/capabilities?assistant=member`, { headers: { Cookie: cookie, Origin: server.origin } });
      const offBody = (await off.json()) as { memory?: { enabled?: boolean; activeCount?: number } };
      expect(offBody.memory).toEqual({ enabled: false, activeCount: 0 });
      await setMemoryConsent(userId, true);

      let opened = 0;
      const props = {
        assistantName: "PropertyZentra Assistant",
        models: [],
        model: "" as const,
        onModelChange: () => {},
        free: true,
        meter: { promptTokens: 0, completionTokens: 0, creditsSen: 0, costUsd: 0, replies: 0, models: [] },
        balanceSen: null,
        lowCredits: false,
        freeToday: null,
        historyOpen: false,
        onToggleHistory: () => {},
        onNewChat: () => {},
        onClose: () => {},
        toolTitles: [],
        language: "en" as const,
        onLanguage: () => {},
        onClearHistory: () => {},
        isDesktop: false,
        t: CHAT_STRINGS.en,
      };
      const onView = render(<DockHeader {...props} memory={{ enabled: true, activeCount: 3 }} onOpenMemory={() => { opened += 1; }} />);
      const onBadge = onView.getByRole("button", { name: /Memory on — 3 saved facts/ });
      expect(onView.getByText("Memory on · 3")).toBeTruthy();
      await userEvent.click(onBadge);
      expect(opened).toBe(1);
      cleanup();

      const offView = render(<DockHeader {...props} memory={{ enabled: false, activeCount: 0 }} />);
      expect(offView.getByText("Memory off")).toBeTruthy();
      expect(offView.getByRole("button", { name: "Memory off — open assistant context." })).toBeTruthy();
      cleanup();
    } finally {
      await db.aiMemory.deleteMany({ where: { id: fact.id } });
      await db.aiMemoryEvent.deleteMany({ where: { scopeId: userId, key: "home_search.context_bedrooms" } });
    }
  }, 60_000);
});
