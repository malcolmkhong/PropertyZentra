/**
 * [INPUT]: depends on the rendered RegisterForm, real Better Auth endpoints through the local app, Prisma user/account/consent rows and mocked Next navigation
 * [OUTPUT]: verifies the Google-primary register page reveals the optional email form and creates a Better Auth account with session, profile fields and default consents
 * [POS]: auth user-flow test for the public registration screen and Better Auth sign-up
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { createElement, type ComponentType } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import { connectLocalApp, installAppFetch, restoreAppFetch, type LocalApp } from "../../support/app-client";

const WAIT = { timeout: 20_000, interval: 250 };
const REGISTER_PASSWORD = "RegisterFlowPass123!";
const push = mock(() => {});
const refresh = mock(() => {});

let server: LocalApp;
let RegisterForm: ComponentType<{ googleEnabled: boolean }>;
let email = "";

async function cleanupUser(accountEmail: string): Promise<void> {
  if (!accountEmail) return;
  const user = await db.user.findUnique({ where: { email: accountEmail }, select: { id: true } });
  if (!user) return;
  await db.session.deleteMany({ where: { userId: user.id } });
  await db.account.deleteMany({ where: { userId: user.id } });
  await db.aiDataConsent.deleteMany({ where: { userId: user.id } });
  await db.user.delete({ where: { id: user.id } });
}

beforeAll(async () => {
  mock.module("next/navigation", () => ({
    useRouter: () => ({ push, refresh }),
    useSearchParams: () => new URLSearchParams(),
  }));
  mock.module("next/link", () => ({
    default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
      createElement("a", { href: String(href), ...rest }, children),
  }));
  server = await connectLocalApp();
  installAppFetch(server);
  ({ RegisterForm } = await import("@/app/(auth)/register/_components/register-form"));
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  await cleanupUser(email);
  await db.$disconnect();
});

describe("Public registration with Google primary and email optional", () => {
  test("Use email instead reveals the form; submitting creates Better Auth credentials, session and consents", async () => {
    email = `ui-register-${Date.now()}@gmail.com`;
    const user = userEvent.setup();
    const view = render(<RegisterForm googleEnabled />);

    await user.click(view.getByRole("button", { name: "Use email instead" }));
    await user.type(view.getByPlaceholderText("e.g. Nurul Aisyah binti Ahmad"), "UI Register");
    await user.type(view.getByPlaceholderText("you@example.com"), email);
    await user.type(view.getByPlaceholderText("Minimum 8 characters"), REGISTER_PASSWORD);
    await user.type(view.getByPlaceholderText("Repeat your password"), REGISTER_PASSWORD);
    await user.type(view.getByPlaceholderText("+60 12-345 6789"), "+60 12-345 6789");

    const submit = view.getByRole("button", { name: "Create account" }) as HTMLButtonElement;
    await waitFor(() => expect(submit.disabled).toBe(false), WAIT);
    await user.click(submit);

    await waitFor(() => expect(push).toHaveBeenCalledWith("/account?welcome=1"), WAIT);
    await waitFor(async () => {
      const record = await db.user.findUnique({
        where: { email },
        select: { id: true, role: true, phone: true, newsletter: true },
      });
      expect(record).toMatchObject({ role: "USER", phone: "+60 12-345 6789", newsletter: true });
    }, WAIT);

    const record = await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    const account = await db.account.findFirst({
      where: { userId: record.id, providerId: "credential" },
      select: { id: true, accountId: true },
    });
    expect(account).toBeTruthy();
    const consents = await db.aiDataConsent.findMany({ where: { userId: record.id }, select: { status: true, source: true } });
    expect(consents.length).toBe(5);
  });
});
