/**
 * [INPUT]: depends on local Next server, real Better Auth user/consent rows, memory services and rendered HomeSearchMemoryForm
 * [OUTPUT]: proves the Sources view shows used facts, records relevant/not relevant feedback, applies corrections and enforces API boundaries
 * [POS]: real user-flow test for M3 retrieval sources and feedback
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import { anonymousFetch, installAppFetch, restoreAppFetch, connectLocalApp, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";
import { HomeSearchMemoryForm } from "@/app/(account)/account/home-search/_components/home-search-memory-form";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now();
const EMAIL = `memory-sources-${STAMP}@gmail.com`;
const WAIT = { timeout: 20_000, interval: 250 };

let server: LocalApp;
let userId = "";
let cookie = "";

async function setMemoryConsent(active: boolean) {
  const { setConsent } = await import("@/features/consent");
  await setConsent(userId, "AI_MEMORY", active, "2026-12-22", "flow-test");
}

beforeAll(async () => {
  server = await connectLocalApp();
  const created = await signUpWithPassword({ origin: server.origin, name: "Sources Flow", email: EMAIL, password: PASSWORD });
  userId = created.userId;
  await db.user.update({ where: { id: userId }, data: { status: "ACTIVE", role: "USER" } });
  cookie = await signInWithPassword(EMAIL, PASSWORD);
  installAppFetch({ origin: server.origin, cookie });
  await setMemoryConsent(true);
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  if (userId) {
    await db.chatSession.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.aiMemory.deleteMany({ where: { scopeId: userId } }).catch(() => undefined);
    await db.aiMemoryEvent.deleteMany({ where: { scopeId: userId } }).catch(() => undefined);
    await db.aiDataConsent.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.session.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

function headers(): HeadersInit {
  return { Cookie: cookie, "Content-Type": "application/json", Origin: server.origin };
}

describe("M3 account memory sources and feedback", () => {
  test("rendered Sources view shows why memory was used, saves feedback and applies a correction", async () => {
    const { commitMemory, recordMemoryRetrieval, retrieveMemory } = await import("@/features/memory");
    const { resolveChatMemoryScope } = await import("@/lib/ai/chat-memory-context");
    const scope = resolveChatMemoryScope({ assistant: "MEMBER", account: { id: userId, role: "USER" }, sessionId: "sources-flow" })!;
    const areas = await commitMemory({ scope, key: "home_search.areas", value: "Cheras, KL", category: "preference", confidence: 0.9, actorId: userId });
    const retrieved = await retrieveMemory({ scopes: [scope], query: "Which areas should I consider for a condo?" });
    expect(retrieved.items.map((item) => item.fact.key)).toContain("home_search.areas");
    await recordMemoryRetrieval({ items: retrieved.items, actorId: userId, chatSessionId: null });
    try {
      const view = render(<HomeSearchMemoryForm />);
      await waitFor(() => expect(view.getByText("Memory used in recent answers")).toBeTruthy(), WAIT);
      await waitFor(() => expect(view.getAllByText("Cheras, KL").length).toBeGreaterThanOrEqual(2), WAIT);
      expect(view.getByText("Why this memory")).toBeTruthy();
      expect(view.getByText("Matched words in this message.")).toBeTruthy();

      await userEvent.click(view.getByRole("button", { name: "Relevant" }));
      await waitFor(() => expect(view.getByText(/feedback: relevant/)).toBeTruthy(), WAIT);
      const relevant = await db.aiMemoryEvent.findFirstOrThrow({ where: { scopeId: userId, key: "home_search.areas", action: "feedback_relevant" } });
      expect(relevant.meta).toContain(areas.id);
      expect(relevant.meta).not.toContain("Cheras");

      await userEvent.click(view.getByRole("button", { name: "Correct" }));
      const input = await view.findByLabelText("Corrected memory value");
      await userEvent.clear(input);
      await userEvent.type(input, "Cheras, Kuala Lumpur");
      await userEvent.click(view.getByRole("button", { name: "Save correction" }));
      await waitFor(() => expect(view.getByText(/feedback: correction/)).toBeTruthy(), WAIT);
      await waitFor(() => expect(view.getAllByText("Cheras, Kuala Lumpur").length).toBeGreaterThanOrEqual(2), WAIT);
      const afterCorrection = await db.aiMemory.findUniqueOrThrow({ where: { id: areas.id } });
      expect(JSON.parse(afterCorrection.value)).toBe("Cheras, Kuala Lumpur");
      expect(await db.aiMemoryRevision.count({ where: { memoryId: areas.id, action: "edited" } })).toBeGreaterThanOrEqual(1);
      expect(await db.aiMemoryEvent.count({ where: { scopeId: userId, key: "home_search.areas", action: "feedback_correction" } })).toBe(1);

      await userEvent.click(view.getByRole("button", { name: "Not relevant" }));
      await waitFor(() => expect(view.getByText(/feedback: not relevant/)).toBeTruthy(), WAIT);
      expect(await db.aiMemoryEvent.count({ where: { scopeId: userId, key: "home_search.areas", action: "feedback_not_relevant" } })).toBe(1);
      cleanup();
    } finally {
      await db.aiMemoryEvent.deleteMany({ where: { scopeId: userId } });
      await db.aiMemory.deleteMany({ where: { scopeId: userId } });
    }
  }, 60_000);

  test("feedback API enforces consent, ownership, verdict validation and session", async () => {
    await setMemoryConsent(false);
    const blocked = await fetch(`${server.origin}/api/account/memory/feedback`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ memoryId: "not-mine", verdict: "relevant" }),
    });
    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as { code?: string }).code).toBe("AI_MEMORY_CONSENT_REQUIRED");
    await setMemoryConsent(true);

    const invalid = await fetch(`${server.origin}/api/account/memory/feedback`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ memoryId: "not-mine", verdict: "bogus" }),
    });
    expect(invalid.status).toBe(400);
    const missing = await fetch(`${server.origin}/api/account/memory/feedback`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ memoryId: "not-mine", verdict: "relevant" }),
    });
    expect(missing.status).toBe(404);

    const anonymous = await anonymousFetch()(`${server.origin}/api/account/memory/sources`, {
      headers: { Origin: server.origin },
    });
    expect(anonymous.status).toBe(401);
  });
});
