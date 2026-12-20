import { expect, test, type Page } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { DEMO_ACCOUNTS } from "../../src/lib/auth/demo-accounts";
import { loadEnvFiles } from "./load-env";

loadEnvFiles();

const connectionString = (process.env.DATABASE_URL ?? "").trim();
if (!connectionString) throw new Error("DATABASE_URL is required for browser E2E tests");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const USER = DEMO_ACCOUNTS.find((account) => account.role === "USER")!;
const SETTING_KEY = "aiAssistants";
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const createdSessionIds: string[] = [];
let activeSessionId = "";
let originalSetting: { value: string; group: string; label: string | null } | null = null;
let clientIpCounter = 20;

function nextClientIp(): string {
  clientIpCounter += 1;
  return `198.51.100.${clientIpCounter}`;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const user = await db.user.findUnique({ where: { email: USER.email }, select: { id: true, status: true } });
  if (!user) throw new Error("Demo USER account is missing; run `bun run db:demo-accounts` first");
  if (user.status !== "ACTIVE") throw new Error(`Demo USER account is ${user.status}; expected ACTIVE`);

  const setting = await db.setting.findUnique({ where: { key: SETTING_KEY }, select: { value: true, group: true, label: true } });
  originalSetting = setting ?? null;
  const file = setting ? JSON.parse(setting.value) as { version?: number; assistants?: Record<string, Record<string, unknown>> } : { version: 1, assistants: {} };
  file.version = 1;
  file.assistants = file.assistants ?? {};
  const member = file.assistants.MEMBER ?? {};
  const models = Array.from({ length: 24 }, (_, index) => ({
    ref: `minimax:model-${String(index + 1).padStart(2, "0")}`,
    label: `Model ${index + 1}`,
    note: `E2E model option ${index + 1}`,
    creditSenPer1k: 10,
    tier: "fast",
  }));
  file.assistants.MEMBER = {
    ...member,
    key: "MEMBER",
    enabled: true,
    name: "PropertyZentra Assistant",
    greeting: "",
    instructions: "",
    starters: [],
    models,
    defaultModel: models[0].ref,
    maxSteps: 6,
    timeBudgetSec: 90,
    chargeCredits: false,
    confirmChanges: "always",
  };
  await db.setting.upsert({
    where: { key: SETTING_KEY },
    create: { key: SETTING_KEY, value: JSON.stringify(file), group: "ai", label: "AI assistants (managed on the Assistants page)" },
    update: { value: JSON.stringify(file) },
  });

  const now = Date.now();
  const active = await db.chatSession.create({
    data: {
      userId: user.id,
      assistant: "MEMBER",
      title: `E2E dock active ${runId}`,
      messageCount: 1,
      model: models[0].ref,
      lastMessageAt: new Date(now),
    },
    select: { id: true },
  });
  createdSessionIds.push(active.id);
  activeSessionId = active.id;

  const message = await db.chatMessage.create({
    data: {
      sessionId: active.id,
      role: "ASSISTANT",
      content: "Here is a summary of the selected listings. The dock renders stored replies, reasoning, tables and cards from real session data.",
      model: models[0].ref,
      promptTokens: 120,
      completionTokens: 80,
      creditsSen: 0,
      createdAt: new Date(now),
      meta: JSON.stringify({
        ui: { v: 1, blocks: [`blk_${runId}_dt`, `blk_${runId}_lc`, `blk_${runId}_ac`] },
        tools: [{
          tool: "property_search",
          title: "Searching Kuala Lumpur listings with a deliberately long descriptive step title for wrapping",
          thought: "Narrowing the matching listings before preparing the comparison.",
          input: { city: "Kuala Lumpur", min_price: 500000, note: "A".repeat(140) },
          output: "Found 12 listings",
          reasoning: "Reasoning step text ".repeat(30),
        }],
        usage: { model: "Model 1", modelRef: models[0].ref, promptTokens: 120, completionTokens: 80, totalTokens: 200, creditsSen: 0, costUsd: 0 },
      }),
    },
    select: { id: true },
  });

  const blockBase = {
    sessionId: active.id,
    messageId: message.id,
    turnId: message.id,
    rev: 0,
    ownerKind: "TURN",
    ownerRef: null,
    version: 1,
    state: null,
    source: null,
    supersedes: null,
  } as const;

  await db.chatBlock.createMany({
    data: [
      {
        ...blockBase,
        id: `blk_${runId}_dt`,
        alias: "b1",
        seq: 0,
        component: "data-table",
        status: "READY",
        props: JSON.stringify({
          title: "Selected Kuala Lumpur condominiums — comparison table",
          columns: ["Area", "Median price", "Median psf"],
          rows: [["KLCC", "RM 1,250,000", "RM 1,120"], ["Mont Kiara", "RM 980,000", "RM 780"]],
        }),
        fallback: "Table: Area | Median price | Median psf",
      },
      {
        ...blockBase,
        id: `blk_${runId}_lc`,
        alias: "b2",
        seq: 1,
        component: "listing-cards",
        status: "READY",
        props: JSON.stringify({
          variant: "search",
          total: 2,
          items: [
            {
              id: `prop-${runId}-1`,
              slug: `e2e-condo-${runId}`,
              title: "Sunway Velocity Residence",
              price: "RM 760,000",
              priceValue: 760000,
              originalPrice: 820000,
              listingType: "SALE",
              propertyType: "Serviced Residence",
              propertyTypeCode: "SERVICED_RESIDENCE",
              tenure: "Freehold",
              tenureCode: "FREEHOLD",
              bedrooms: 3,
              bathrooms: 2,
              carParks: 1,
              builtUp: 980,
              city: "Cheras",
              address: "Cheras, Kuala Lumpur",
              image: "/uploads/seed/placeholder.webp",
              featured: true,
              status: "ACTIVE",
            },
            {
              id: `prop-${runId}-2`,
              slug: `e2e-condo-${runId}-2`,
              title: "The Horizon Bangsar South",
              price: "RM 880,000",
              priceValue: 880000,
              listingType: "SALE",
              propertyType: "Condominium",
              propertyTypeCode: "CONDOMINIUM",
              tenure: "Freehold",
              tenureCode: "FREEHOLD",
              bedrooms: 2,
              bathrooms: 2,
              carParks: 1,
              builtUp: 900,
              city: "Bangsar South",
              address: "Bangsar South, Kuala Lumpur",
              image: "/uploads/seed/placeholder.webp",
              status: "ACTIVE",
            },
          ],
        }),
        fallback: "Listings: Sunway Velocity Residence, The Horizon Bangsar South",
      },
      {
        ...blockBase,
        id: `blk_${runId}_ac`,
        alias: "b3",
        seq: 2,
        component: "area-compare",
        status: "READY",
        props: JSON.stringify({
          source: "market",
          columns: ["price", "psf", "volume", "yoy"],
          sort: "psf",
          rows: Array.from({ length: 30 }, (_, index) => ({
            slug: `e2e-area-${index}`,
            name: `Area ${index + 1}`,
            state: "Kuala Lumpur",
            price: 500000 + index * 10000,
            psf: 400 + index * 5,
            volume: 50 + index,
            yoy: index % 2 === 0 ? 2.1 : -1.2,
          })),
        }),
        fallback: "Area comparison table",
      },
    ],
  });

  await db.aiChatSummary.create({
    data: {
      chatSessionId: active.id,
      fromMessageId: message.id,
      toMessageId: message.id,
      summary: Array.from({ length: 8 }, (_, index) => `- Point ${index + 1}: a long rolling summary line for layout verification.`).join("\n"),
      tokenEstimate: 120,
      status: "active",
    },
  });

  for (let index = 0; index < 15; index += 1) {
    const extra = await db.chatSession.create({
      data: {
        userId: user.id,
        assistant: "MEMBER",
        title: `E2E dock history ${runId} ${String(index + 1).padStart(2, "0")} — a deliberately long session title`,
        messageCount: 1,
        lastMessageAt: new Date(now - (index + 1) * 60_000),
      },
      select: { id: true },
    });
    createdSessionIds.push(extra.id);
  }
});

test.afterAll(async () => {
  try {
    if (createdSessionIds.length > 0) {
      await db.aiChatSummary.deleteMany({ where: { chatSessionId: { in: createdSessionIds } } });
      await db.chatSession.deleteMany({ where: { id: { in: createdSessionIds } } });
    }
    if (originalSetting) {
      await db.setting.update({ where: { key: SETTING_KEY }, data: originalSetting });
    } else {
      await db.setting.deleteMany({ where: { key: SETTING_KEY } });
    }
  } finally {
    await db.$disconnect();
  }
});

test.afterEach(async ({ page }) => {
  await page.context().request.post("/api/auth/sign-out", { failOnStatusCode: false }).catch(() => undefined);
});

const DEFAULT_GEOMETRY = { x: 100, y: 80, w: 420, h: 580 };

async function setDockGeometry(page: Page, geometry = DEFAULT_GEOMETRY): Promise<void> {
  await page.addInitScript((value) => {
    localStorage.setItem("propertyzentra-ai-dock", JSON.stringify({ state: { open: false, language: "en", geometry: value }, version: 0 }));
  }, geometry);
}

async function signInWithApi(page: Page): Promise<void> {
  await page.goto("/login?portal=user");
  const origin = new URL(page.url()).origin;
  const response = await page.context().request.post(`${origin}/api/auth/sign-in/email`, {
    headers: { Origin: origin, "X-Forwarded-For": nextClientIp() },
    data: { email: USER.email, password: USER.password },
  });
  expect(response.ok(), `demo USER sign-in failed: ${response.status()}`).toBeTruthy();
}

async function openLinkedDock(page: Page, geometry = DEFAULT_GEOMETRY) {
  await setDockGeometry(page, geometry);
  await page.goto(`/?aiChat=${encodeURIComponent(activeSessionId)}`);
  const dock = page.getByRole("dialog", { name: "PropertyZentra Assistant" });
  await expect(dock).toBeVisible();
  await expect(dock.getByText(/Here is a summary of the selected listings/)).toBeVisible();
  await expect(dock.locator('[data-component="data-table"]')).toBeVisible();
  return dock;
}

test("signs in through the login UI and opens the linked dock chat", async ({ page }) => {
  await page.goto("/login?portal=user");
  await page.getByRole("button", { name: "Use email instead" }).click();
  await page.getByLabel("Email").fill(USER.email);
  await page.getByLabel("Password", { exact: true }).fill(USER.password);
  await page.getByRole("button", { name: /Sign in to/ }).click();
  await page.waitForURL(/\/account/, { timeout: 30_000 });
  await openLinkedDock(page);
});

test("thought-process details occupy the full content column", async ({ page }) => {
  await signInWithApi(page);
  const dock = await openLinkedDock(page);
  await dock.getByRole("button", { name: "Thought process" }).click();
  await dock.getByRole("button", { name: /Searching Kuala Lumpur listings/ }).click();
  const body = dock.locator('[data-slot="chain-of-thought-body"]');
  await expect(body).toBeVisible();
  const metrics = await body.evaluate((element) => {
    const grid = element.parentElement!;
    const bodyBox = element.getBoundingClientRect();
    const gridBox = grid.getBoundingClientRect();
    return { bodyWidth: bodyBox.width, gridWidth: gridBox.width, leftOffset: bodyBox.left - gridBox.left };
  });
  expect(metrics.leftOffset).toBeGreaterThan(0);
  expect(metrics.bodyWidth / metrics.gridWidth).toBeGreaterThan(0.8);
});

test("history and expanded context keep the composer inside a minimum-height dock", async ({ page }) => {
  await signInWithApi(page);
  const dock = await openLinkedDock(page, { x: 80, y: 60, w: 340, h: 420 });
  await dock.getByRole("button", { name: "History" }).click();
  await dock.getByRole("button", { name: /Context & summary/ }).click();
  await expect(dock.getByText(/Point 1: a long rolling summary line/)).toBeVisible();
  const dockBox = await dock.boundingBox();
  const composerBox = await dock.locator("textarea").boundingBox();
  expect(dockBox).toBeTruthy();
  expect(composerBox).toBeTruthy();
  expect(composerBox!.y + composerBox!.height).toBeLessThanOrEqual(dockBox!.y + dockBox!.height + 1);
  const historyScroll = await dock.locator('nav[aria-label="History"]').evaluate((nav) => {
    const wrapper = nav.parentElement!;
    return { overflowY: getComputedStyle(wrapper).overflowY, scrollHeight: wrapper.scrollHeight, clientHeight: wrapper.clientHeight };
  });
  expect(["auto", "scroll"]).toContain(historyScroll.overflowY);
  expect(historyScroll.scrollHeight).toBeGreaterThan(historyScroll.clientHeight);
});

test("Expand controls do not cover block headings", async ({ page }) => {
  await signInWithApi(page);
  const dock = await openLinkedDock(page);
  const targets = [
    { selector: '[data-component="data-table"]', text: "Selected Kuala Lumpur condominiums" },
    { selector: '[data-component="listing-cards"]', text: "2 listing(s)" },
  ];
  for (const target of targets) {
    const block = dock.locator(target.selector);
    const expand = block.getByRole("button", { name: /^Expand:/ });
    const heading = block.getByText(target.text, { exact: false }).first();
    await expect(expand).toBeAttached();
    await expect(heading).toBeAttached();
    const expandBox = await expand.boundingBox();
    const textRect = await heading.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
    });
    expect(expandBox).toBeTruthy();
    if (textRect.bottom > expandBox!.y && textRect.top < expandBox!.y + expandBox!.height) {
      expect(textRect.right).toBeLessThanOrEqual(expandBox!.x + 1);
    }
  }
});

test("model picker caps and scrolls inside the viewport", async ({ page }) => {
  await signInWithApi(page);
  const dock = await openLinkedDock(page);
  await dock.getByRole("button", { name: /^Model:/ }).click();
  const list = page.locator('[data-slot="command-list"]').first();
  await expect(list).toBeVisible();
  const box = await list.boundingBox();
  expect(box).toBeTruthy();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(box!.height).toBeLessThanOrEqual(400);
  const before = await list.evaluate((element) => ({ scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }));
  expect(before.scrollHeight).toBeGreaterThan(before.clientHeight);
  await list.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
});

test("property card badges stay clear of save and compare actions", async ({ page }) => {
  await signInWithApi(page);
  const dock = await openLinkedDock(page);
  const card = dock.locator('[data-component="listing-cards"] article').first();
  await expect(card).toBeVisible();
  const badges = card.locator('[data-slot="property-card-badges"]');
  const actions = card.locator('[data-slot="property-card-actions"]');
  const badgeBox = await badges.boundingBox();
  const actionBox = await actions.boundingBox();
  expect(badgeBox).toBeTruthy();
  expect(actionBox).toBeTruthy();
  expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(actionBox!.x + 0.5);
});

test("resizing from the west edge keeps the opposite edge fixed", async ({ page }) => {
  await signInWithApi(page);
  const dock = await openLinkedDock(page);
  const before = await dock.boundingBox();
  expect(before).toBeTruthy();
  const handle = dock.locator('[data-resize-direction="w"]');
  const handleBox = await handle.boundingBox();
  expect(handleBox).toBeTruthy();
  const startX = handleBox!.x + handleBox!.width / 2;
  const startY = handleBox!.y + handleBox!.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 260, startY, { steps: 8 });
  await page.mouse.up();
  const after = await dock.boundingBox();
  expect(after).toBeTruthy();
  expect(after!.width).toBeGreaterThanOrEqual(339);
  expect(after!.width).toBeLessThanOrEqual(341);
  expect(Math.abs(after!.x + after!.width - (before!.x + before!.width))).toBeLessThanOrEqual(2);
});

test("temporary viewport shrink does not permanently shrink saved geometry", async ({ page }) => {
  await signInWithApi(page);
  const dock = await openLinkedDock(page);
  const initial = await dock.boundingBox();
  expect(initial).toBeTruthy();
  await page.setViewportSize({ width: 900, height: 520 });
  await expect.poll(async () => (await dock.boundingBox())?.height ?? 0).toBeLessThan(520);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(async () => Math.round((await dock.boundingBox())?.height ?? 0), { timeout: 5_000 }).toBe(Math.round(initial!.height));
});

test("sticky area-table header remains visible while scrolling", async ({ page }) => {
  await signInWithApi(page);
  const dock = await openLinkedDock(page);
  const scroller = dock.locator('[data-testid="area-table-scroll"]');
  await expect(scroller).toBeVisible();
  const metrics = await scroller.evaluate((element) => {
    element.scrollTop = 220;
    const box = element.getBoundingClientRect();
    const head = element.querySelector("thead")!.getBoundingClientRect();
    return { scrollTop: element.scrollTop, boxTop: box.top, headTop: head.top, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight };
  });
  expect(metrics.scrollTop).toBeGreaterThan(100);
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
  expect(metrics.headTop).toBeGreaterThanOrEqual(metrics.boxTop - 2);
  expect(metrics.headTop - metrics.boxTop).toBeLessThanOrEqual(4);
});

test("mobile dock opens as a viewport-contained bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInWithApi(page);
  await setDockGeometry(page);
  await page.goto(`/?aiChat=${encodeURIComponent(activeSessionId)}`);
  const drawer = page.locator('[data-slot="drawer-content"]').first();
  await expect(drawer).toBeVisible({ timeout: 30_000 });
  const box = await drawer.boundingBox();
  expect(box).toBeTruthy();
  expect(box!.width).toBeLessThanOrEqual(390);
  expect(box!.height).toBeLessThanOrEqual(844 * 0.93);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(overflow).toBe(true);
});
