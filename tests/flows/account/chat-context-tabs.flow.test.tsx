/**
 * [INPUT]: depends on local Next server, real member user, real KB rows/messages, rendered ContextPanel and ChatScroll
 * [OUTPUT]: proves knowledge/usage context tabs, source title/version/date/scope, retrieval failure states and KB-unavailable badge through real app data
 * [POS]: real user-flow test for Phase 2/3 context panel knowledge/usage tabs and reply unavailable state
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import { db } from "@/lib/core/db";
import { ContextPanel } from "@/components/chat/context-panel";
import { ChatScroll } from "@/components/chat/chat-scroll";
import { DockProvider } from "@/components/chat/dock-context";
import type { ChatMessage } from "@/components/chat/chat-types";
import type { ChatContextMeta } from "@/lib/ai/chat-context";
import { importDocument, publishDocument } from "@/features/knowledge-base";
import { dockContextStub } from "../../genui/fixtures/render-context";
import { connectLocalApp, installAppFetch, restoreAppFetch, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now();
const WAIT = { timeout: 20_000, interval: 250 };
const MEMBER_EMAIL = `context-tabs-${STAMP}@gmail.com`;
const KB_TITLE = `Context guidance ${STAMP}`;

let server: LocalApp;
let memberId = "";
let memberCookie = "";
let sessionId = "";
let docId = "";

async function until<T>(read: () => T | Promise<T>, ok: (value: T) => boolean, timeout = 20_000): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() - started >= timeout) throw new Error("Timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

beforeAll(async () => {
  server = await connectLocalApp();
  installAppFetch({ origin: server.origin, cookie: "" });
  const member = await signUpWithPassword({ origin: server.origin, name: "Context Member", email: MEMBER_EMAIL, password: PASSWORD });
  memberId = member.userId;
  await db.user.update({ where: { id: memberId }, data: { role: "USER", status: "ACTIVE" } });
  memberCookie = await signInWithPassword(MEMBER_EMAIL, PASSWORD);
  const imported = await importDocument({
    title: KB_TITLE,
    text: "Approved member guidance about saved searches and viewing appointment changes.",
    scope: "ORG",
    accessLevel: "public",
    sourcePath: "test/context-guidance",
    actorId: "test-admin",
  });
  expect(imported.ok).toBe(true);
  docId = imported.documentId!;
  const published = await publishDocument(docId, "test-admin");
  expect(published.ok).toBe(true);
  const session = await db.chatSession.create({ data: { userId: memberId, assistant: "MEMBER", title: "Context tabs chat", messageCount: 2 } });
  sessionId = session.id;
  await db.chatMessage.create({ data: { sessionId, role: "USER", content: "What are the rules?" } });
  await db.chatMessage.create({
    data: {
      sessionId,
      role: "ASSISTANT",
      content: "Here is the approved guidance.",
      meta: JSON.stringify({
        knowledge: {
          sources: [{ sourceNumber: 1, title: KB_TITLE, version: 1, scope: "ORG", date: "2026-12-01T00:00:00.000Z", sourcePath: "test/context-guidance", sourceUrl: null }],
          unavailable: false,
          queries: 1,
        },
        contextMeta: {
          systemTokens: 100, historyTokens: 40, memoryTokens: 20, knowledgeTokens: 30, toolsTokens: 10,
          promptTokens: 220, cachedTokens: 12, summaryUsed: true, memoryUnavailable: false, knowledgeUnavailable: false, summaryUnavailable: false,
        },
      }),
    },
  });
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  if (docId) {
    await db.kbChunk.deleteMany({ where: { documentId: docId } }).catch(() => undefined);
    await db.kbChange.deleteMany({ where: { documentId: docId } }).catch(() => undefined);
    await db.kbDocument.deleteMany({ where: { id: docId } }).catch(() => undefined);
  }
  if (sessionId) {
    await db.chatMessage.deleteMany({ where: { sessionId } }).catch(() => undefined);
    await db.chatSession.deleteMany({ where: { id: sessionId } }).catch(() => undefined);
  }
  if (memberId) {
    await db.session.deleteMany({ where: { userId: memberId } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId: memberId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: memberId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

describe("context panel knowledge and usage tabs", () => {
  test("knowledge endpoint verifies ownership and context panel shows citations, available docs and usage split", async () => {
    const foreign = await fetch(`${server.origin}/api/ai/chat/sessions/${sessionId}/knowledge`, { headers: { Cookie: server.cookie } });
    expect(foreign.status).toBe(404);
    const response = await fetch(`${server.origin}/api/ai/chat/sessions/${sessionId}/knowledge`, { headers: { Cookie: memberCookie } });
    expect(response.status).toBe(200);
    const payload = await response.json() as { available?: boolean; documents?: Array<{ id: string; title: string }>; lastReply?: { sources?: Array<{ title: string; date?: string | null }> } };
    expect(payload.available).toBe(true);
    expect(payload.documents?.some((doc) => doc.id === docId && doc.title === KB_TITLE)).toBe(true);
    expect(payload.lastReply?.sources?.[0]).toMatchObject({ title: KB_TITLE, date: "2026-12-01T00:00:00.000Z" });

    installAppFetch({ origin: server.origin, cookie: memberCookie });
    const knowledge = render(<ContextPanel sessionId={sessionId} language="en" open tab="knowledge" />);
    await waitFor(() => expect(knowledge.getAllByText(new RegExp(KB_TITLE)).length).toBeGreaterThanOrEqual(2), WAIT);
    expect(knowledge.getAllByText("ORG").length).toBeGreaterThanOrEqual(1);
    expect(knowledge.getAllByText("2026-12-01").length).toBeGreaterThanOrEqual(1);
    expect(knowledge.getByText("Sources in the last answer")).toBeTruthy();
    cleanup();

    const context: ChatContextMeta = {
      systemTokens: 100, historyTokens: 40, memoryTokens: 20, knowledgeTokens: 30, toolsTokens: 10,
      promptTokens: 220, cachedTokens: 12, summaryUsed: true,
      memoryUnavailable: true, knowledgeUnavailable: true, summaryUnavailable: false,
    };
    const usage = render(<ContextPanel sessionId={sessionId} language="en" open tab="usage" latestContext={context} />);
    expect(usage.getByText("Context token split (estimated)")).toBeTruthy();
    expect(usage.getByText("Memory unavailable for this reply")).toBeTruthy();
    expect(usage.getByText("Knowledge temporarily unavailable")).toBeTruthy();
    expect(usage.getByText("Rolling summary used")).toBeTruthy();
    cleanup();

    const message: ChatMessage = {
      id: "unavailable-reply",
      role: "ASSISTANT",
      content: "Knowledge is temporarily unavailable; here is general guidance.",
      createdAt: new Date().toISOString(),
      meta: { knowledge: { sources: [], unavailable: true, queries: 1 } },
    };
    const scroll = render(
      <DockProvider value={dockContextStub("en", "USER")}>
        <ChatScroll messages={[message]} liveTurn={null} waitingForReply={false} stopping={false} newestId={null} outcomes={new Map()} greeting="" starters={[]} onSuggestion={() => {}} />
      </DockProvider>,
    );
    await until(() => scroll.queryByText("Knowledge temporarily unavailable"), (node) => node !== null);
    cleanup();
  }, 90_000);
});
