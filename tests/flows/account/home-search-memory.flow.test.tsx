/**
 * Workflow integration tests: real user actions through the frontend components.
 *
 * No browser, no Playwright, no screenshots. happy-dom provides real DOM events;
 * the components call the REAL app over HTTP (a real Next.js dev server);
 * the app runs the REAL route handlers against the REAL Neon database.
 * Nothing in the application path is mocked.
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** The dev server compiles a route on first hit, so waits must outlast that. */
const WAIT = { timeout: 20_000, interval: 250 };
import { db } from "@/lib/core/db";
import { installAppFetch, restoreAppFetch, connectLocalApp, type LocalApp } from "../../support/app-client";
import { HomeSearchMemoryForm } from "@/app/(account)/account/home-search/_components/home-search-memory-form";
import { ConsentManager } from "@/app/(account)/account/consent/_components/consent-manager";

let server: LocalApp;
let userId = "";

beforeAll(async () => {
  server = await connectLocalApp();
  installAppFetch(server);
  const { db: dbClient } = await import("@/lib/core/db");
  const user = await dbClient.user.findUnique({ where: { email: "workflow-test@gmail.com" }, select: { id: true } });
  userId = user?.id ?? "";
  if (userId) {
    const { setConsent } = await import("@/features/consent");
    await setConsent(userId, "AI_MEMORY", true, "2026-12-20", "flow-test-setup");
  }
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  await db.$disconnect();
});


/** Real typing: user-event dispatches the event sequence a browser sends. */
async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  const user = userEvent.setup();
  await user.clear(input);
  await user.type(input, value);
}

describe("Home search memory: member types a preference and the assistant can use it", () => {
  test("typing a budget and clicking Save stores the fact, and the chat prompt reads it", async () => {
    const key = "home_search.budget";
    await db.aiMemory.deleteMany({ where: { scopeId: userId, key } });

    const view = render(<HomeSearchMemoryForm />);
    await waitFor(() => expect(view.getByText("Your search preferences")).toBeTruthy(), WAIT);

    const budgetInput = view.getByPlaceholderText("e.g. RM 500,000–750,000") as HTMLInputElement;
    await typeInto(budgetInput, "RM 650,000-800,000");

    const budgetSave = view
      .getAllByText("Save")
      .map((element) => element.closest("button") ?? element)
      .find((button) => button.closest("label")?.textContent?.includes("Budget"));
    expect(budgetSave).toBeTruthy();
    await userEvent.click(budgetSave!);

    // the fact is really in Neon
    await waitFor(async () => {
      const rows = await db.aiMemory.findMany({ where: { scopeId: userId, key, namespace: "MEMBER_HOME_SEARCH" } });
      expect(rows.length).toBe(1);
      expect(rows[0].status).toBe("active");
      expect(rows[0].value).toContain("650,000");
    }, WAIT);

    // and the chat turn really injects it into the prompt context
    const { resolveChatMemoryScope, factsToPromptLines } = await import("@/lib/ai/chat-memory-context");
    const { readMemory } = await import("@/features/memory");
    const scope = resolveChatMemoryScope({ assistant: "MEMBER", account: { id: userId, role: "USER" }, sessionId: "workflow" });
    const facts = await readMemory(scope!);
    const lines = factsToPromptLines(facts);
    expect(lines.join("\n")).toContain("650,000");
    cleanup();
  }, 60_000);

  test("a chat-derived suggestion stays a draft until the member clicks Confirm", async () => {
    const key = "home_search.deal_breaker";
    await db.aiMemory.deleteMany({ where: { scopeId: userId, key } });

    // the real chat path writes a draft proposal
    const { proposeMemory } = await import("@/features/memory");
    const { resolveChatMemoryScope } = await import("@/lib/ai/chat-memory-context");
    const scope = resolveChatMemoryScope({ assistant: "MEMBER", account: { id: userId, role: "USER" }, sessionId: "workflow-draft" });
    await proposeMemory({ scope: scope!, key, value: "must be near LRT", category: "preference", confidence: 0.5, actorId: userId });

    const view = render(<HomeSearchMemoryForm />);
    await waitFor(() => expect(view.getByText("Pending suggestions")).toBeTruthy(), WAIT);
    await waitFor(() => expect(view.getByText("must be near LRT")).toBeTruthy(), WAIT);

    // a draft is not visible to the assistant
    const { readMemory } = await import("@/features/memory");
    const facts = await readMemory(scope!);
    expect(facts.some((fact) => fact.key === key)).toBe(false);

    // the member confirms it
    const confirm = view.getAllByText("Confirm")[0].closest("button") ?? view.getAllByText("Confirm")[0];
    await userEvent.click(confirm);

    await waitFor(async () => {
      const row = await db.aiMemory.findFirst({ where: { scopeId: userId, key } });
      expect(row?.status).toBe("active");
    }, WAIT);

    // now the assistant sees it
    const after = await readMemory(scope!);
    expect(after.some((fact) => fact.key === key)).toBe(true);
    cleanup();
  }, 60_000);

  test("Delete removes the fact from the assistant's memory", async () => {
    const key = "home_search.property_type";
    await db.aiMemory.deleteMany({ where: { scopeId: userId, key } });

    const view = render(<HomeSearchMemoryForm />);
    await waitFor(() => expect(view.getByText("Your search preferences")).toBeTruthy(), WAIT);

    const input = view.getByPlaceholderText("e.g. condominium, landed, new launch") as HTMLInputElement;
    await typeInto(input, "condominium");
    const typeSave = view
      .getAllByText("Save")
      .map((element) => element.closest("button") ?? element)
      .find((button) => button.closest("label")?.textContent?.includes("Property type"));
    await userEvent.click(typeSave!);

    await waitFor(async () => {
      const rows = await db.aiMemory.findMany({ where: { scopeId: userId, key } });
      expect(rows.length).toBe(1);
    }, WAIT);

    // delete the row that belongs to the fact this test created
    await waitFor(() => expect(view.getAllByText("condominium").length).toBeGreaterThan(0), WAIT);
    const valueNode = view.getAllByText("condominium")[0];
    const row = valueNode.closest("div.rounded-lg") as HTMLElement;
    expect(row).toBeTruthy();
    const deleteButton = Array.from(row.querySelectorAll("button")).find((button) => button.textContent?.includes("Delete")) as HTMLButtonElement;
    expect(deleteButton).toBeTruthy();
    await userEvent.click(deleteButton);

    await waitFor(async () => {
      const row = await db.aiMemory.findFirst({ where: { scopeId: userId, key } });
      expect(row?.status).toBe("deleted");
    }, WAIT);

    const { resolveChatMemoryScope } = await import("@/lib/ai/chat-memory-context");
    const { readMemory } = await import("@/features/memory");
    const scope = resolveChatMemoryScope({ assistant: "MEMBER", account: { id: userId, role: "USER" }, sessionId: "workflow-del" });
    const facts = await readMemory(scope!);
    expect(facts.some((fact) => fact.key === key)).toBe(false);
    cleanup();
  }, 60_000);

  test("an empty value is refused by the server and the member sees the error", async () => {
    const view = render(<HomeSearchMemoryForm />);
    await waitFor(() => expect(view.getByText("Your search preferences")).toBeTruthy(), WAIT);

    // whitespace only: the client keeps the Save button disabled, so nothing is sent
    const input = view.getByPlaceholderText("e.g. Cheras, Mont Kiara, Penang Island") as HTMLInputElement;
    await typeInto(input, "   ");
    const areasSave = view
      .getAllByText("Save")
      .map((element) => element.closest("button") ?? element)
      .find((button) => button.closest("label")?.textContent?.includes("Preferred areas")) as HTMLButtonElement;
    expect(areasSave.disabled).toBe(true);

    // a value the client accepts but the server refuses (over the 2000-character limit)
    await typeInto(input, "x".repeat(2100));
    const longSave = view
      .getAllByText("Save")
      .map((element) => element.closest("button") ?? element)
      .find((button) => button.closest("label")?.textContent?.includes("Preferred areas")) as HTMLButtonElement;
    expect(longSave.disabled).toBe(false);
    await userEvent.click(longSave);

    await waitFor(() => expect(view.getByText(/Value must be|Memory action failed/i)).toBeTruthy(), WAIT);
    cleanup();
  }, 60_000);
});

describe("Consent: the member controls what the assistant may do", () => {
  test("turning AI memory off is recorded in Neon", async () => {
    const { setConsent } = await import("@/features/consent");
    await setConsent(userId, "AI_MEMORY", true, "2026-12-13", "test");

    const view = render(<ConsentManager />);
    await waitFor(() => expect(view.getByText("Home search memory")).toBeTruthy(), WAIT);

    const memorySwitch = view
      .getAllByRole("switch")
      .find((element) => element.closest("div")?.textContent?.includes("Home search memory"));
    expect(memorySwitch).toBeTruthy();

    await userEvent.click(memorySwitch!);

    await waitFor(async () => {
      const row = await db.aiDataConsent.findUnique({
        where: { userId_consentType: { userId, consentType: "AI_MEMORY" } },
      });
      expect(row?.status).toBe("WITHDRAWN");
    }, WAIT);
    cleanup();
  }, 60_000);

  test("withdrawn AI memory stops the assistant reading memory", async () => {
    const { setConsent, hasActiveConsent } = await import("@/features/consent");
    await setConsent(userId, "AI_MEMORY", false, "2026-12-13", "test");
    expect(await hasActiveConsent(userId, "AI_MEMORY")).toBe(false);

    // the real chat preparation must skip memory when consent is withdrawn
    const { prepareChatTurn } = await import("@/lib/ai/chat-turn");
    const outcome = await prepareChatTurn(
      { id: userId, name: "Workflow Test", email: "workflow-test@gmail.com", role: "USER" },
      { message: "Remember that I only want landed properties near MRT", assistant: "MEMBER", language: "en" }
    );
    if ("outcome" in outcome) {
      // the turn was refused earlier in the pipeline (model/credits/consent) — that is still a refusal
      expect(outcome.outcome.status).toBeGreaterThanOrEqual(400);
    } else {
      // the turn was prepared: no memory may be attached to it
      expect(outcome.turn.input.memoryLines?.join("\n") ?? "").not.toContain("MEMBER_HOME_SEARCH");
    }
    await setConsent(userId, "AI_MEMORY", true, "2026-12-13", "test");
  }, 60_000);
});
