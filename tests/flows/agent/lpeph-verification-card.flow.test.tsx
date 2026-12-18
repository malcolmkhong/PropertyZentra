/**
 * [INPUT]: depends on the rendered LpephVerificationCard, real Better Auth session, local LPEPH fixture, and Prisma
 * [OUTPUT]: proves the user-side one-form verification card submits a registration number and shows the fetched LPEPH profile
 * [POS]: rendered UI flow test for the LPEPH verification plan
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { createElement, type ComponentType } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import type { LpephVerificationData } from "@/components/agent/lpeph-verification-card";
import { LPEPH_FIXTURE } from "../../support/lpeph-bis-fixture";
import { connectLocalApp, installAppFetch, restoreAppFetch, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";

const WAIT = { timeout: 20_000, interval: 250 };
const UI_PASSWORD = "LpephUiPass123!";
const refresh = mock(() => {});

let server: LocalApp;
let userId = "";
let email = "";
let cookie = "";
let LpephVerificationCard: ComponentType<{ data: LpephVerificationData }>;

beforeAll(async () => {
  mock.module("next/navigation", () => ({
    useRouter: () => ({ push: () => {}, refresh }),
    useSearchParams: () => new URLSearchParams(),
  }));
  mock.module("next/image", () => ({
    default: ({ alt, src, width, height, className }: { alt: string; src: string; width: number; height: number; className?: string }) =>
      createElement("img", { alt, src, width, height, className }),
  }));
  server = await connectLocalApp();
  email = `ui-lpeph-${Date.now()}@gmail.com`;
  const signedUp = await signUpWithPassword({
    origin: server.origin,
    name: LPEPH_FIXTURE.negotiator.name,
    email,
    password: UI_PASSWORD,
  });
  userId = signedUp.userId;
  await db.user.update({ where: { id: userId }, data: { status: "ACTIVE" } });
  cookie = await signInWithPassword(email, UI_PASSWORD);
  installAppFetch({ origin: server.origin, cookie });
  ({ LpephVerificationCard } = await import("@/components/agent/lpeph-verification-card"));
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  if (userId) {
    await db.session.deleteMany({ where: { userId } });
    await db.account.deleteMany({ where: { userId } });
    await db.aiDataConsent.deleteMany({ where: { userId } });
    await db.user.deleteMany({ where: { id: userId } });
  }
  await db.$disconnect();
});

describe("LPEPH verification card", () => {
  test("user selects Negotiator, enters a number, and sees the fetched profile", async () => {
    const user = userEvent.setup();
    const view = render(
      <LpephVerificationCard
        data={{
          status: "UNVERIFIED",
          category: null,
          registrationNumber: null,
          verifiedName: null,
          verifiedFirm: null,
          verifiedFirmNo: null,
          verifiedAt: null,
          expiresAt: null,
          photoUrl: null,
          reason: null,
        }}
      />,
    );

    await user.click(view.getByLabelText("Negotiator"));
    await user.type(view.getByLabelText("Registration number"), "90001");
    await user.click(view.getByRole("button", { name: "Verify with LPEPH" }));

    await waitFor(() => expect(view.getByText(LPEPH_FIXTURE.negotiator.name)).toBeTruthy(), WAIT);
    expect(view.getByText(LPEPH_FIXTURE.negotiator.firm, { exact: false })).toBeTruthy();
    expect(view.getByText(LPEPH_FIXTURE.negotiator.registrationNumber, { exact: false })).toBeTruthy();
    expect(view.getByText("Verified", { exact: false })).toBeTruthy();

    const stored = await db.user.findUnique({
      where: { id: userId },
      select: { licenseVerificationStatus: true, licenseVerifiedName: true, agency: true, license: true },
    });
    expect(stored).toMatchObject({
      licenseVerificationStatus: "VERIFIED",
      licenseVerifiedName: LPEPH_FIXTURE.negotiator.name,
      agency: LPEPH_FIXTURE.negotiator.firm,
      license: LPEPH_FIXTURE.negotiator.registrationNumber,
    });
  });
});
