/**
 * [INPUT]: depends on real Prisma DB and src/features/memory read/write/usage services
 * [OUTPUT]: verifies token-cap packing, retrieval usage counters and category expiry against real rows
 * [POS]: integration test for M1 memory correctness contracts; no provider network call
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { commitMemory, memoryExpiryFor, readMemory, recordMemoryUsage } from "@/features/memory";
import type { MemoryScope } from "@/features/memory";

const MARK = `memory-m1-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const scope: MemoryScope = {
  scopeType: "MEMBER",
  scopeId: MARK,
  assistant: "MEMBER",
  namespace: "MEMBER_HOME_SEARCH",
  accessLevel: "private",
};
const DAY_MS = 24 * 60 * 60 * 1000;

afterAll(async () => {
  await db.aiMemory.deleteMany({ where: { scopeId: MARK } }).catch(() => undefined);
  await db.aiMemoryEvent.deleteMany({ where: { scopeId: MARK } }).catch(() => undefined);
  await db.$disconnect();
});

describe("memory lifecycle M1", () => {
  test("readMemory clips an oversized first fact and keeps the total within the token cap", async () => {
    const huge = "x".repeat(10_000);
    await commitMemory({ scope, key: "huge", value: huge, category: "fact", confidence: 0.9, actorId: MARK });
    const facts = await readMemory(scope, 50);
    expect(facts.length).toBe(1);
    const tokens = facts.reduce((sum, fact) => sum + Math.ceil((fact.key.length + fact.value.length) / 4), 0);
    expect(tokens).toBeLessThanOrEqual(50);
    expect(JSON.parse(facts[0].value)).toContain("…");
    expect(facts[0].value.length).toBeLessThan(JSON.stringify(huge).length);
  });

  test("readMemory skips an oversized later fact and keeps smaller facts", async () => {
    await db.aiMemory.deleteMany({ where: { scopeId: MARK } });
    await commitMemory({ scope, key: "small", value: "ok", category: "fact", confidence: 0.9, actorId: MARK });
    await commitMemory({ scope, key: "oversized", value: "y".repeat(2000), category: "fact", confidence: 0.8, actorId: MARK });
    const facts = await readMemory(scope, 4);
    expect(facts.map((fact) => fact.key)).toEqual(["small"]);
    const tokens = facts.reduce((sum, fact) => sum + Math.ceil((fact.key.length + fact.value.length) / 4), 0);
    expect(tokens).toBeLessThanOrEqual(4);
  });

  test("recordMemoryUsage bumps counters without changing the edit timestamp or crossing scopes", async () => {
    await db.aiMemory.deleteMany({ where: { scopeId: MARK } });
    const created = await commitMemory({ scope, key: "usage", value: "count me", category: "preference", confidence: 0.9, actorId: MARK });
    const before = await db.aiMemory.findUniqueOrThrow({ where: { id: created.id } });
    const usedAt = new Date(Date.now() + 1000);
    const changed = await recordMemoryUsage(scope, [created.id], usedAt);
    expect(changed).toBe(1);
    const after = await db.aiMemory.findUniqueOrThrow({ where: { id: created.id } });
    expect(after.useCount).toBe(1);
    expect(after.lastUsedAt?.toISOString()).toBe(usedAt.toISOString());
    expect(after.updatedAt.toISOString()).toBe(before.updatedAt.toISOString());

    const wrongScope: MemoryScope = { ...scope, scopeId: `${MARK}-other` };
    expect(await recordMemoryUsage(wrongScope, [created.id], usedAt)).toBe(0);
    expect((await db.aiMemory.findUniqueOrThrow({ where: { id: created.id } })).useCount).toBe(1);
  });

  test("category expiry gives temporary facts a short lifetime and explicit facts a longer one", () => {
    const now = new Date("2026-12-21T00:00:00.000Z");
    expect(memoryExpiryFor("temporary", now).getTime() - now.getTime()).toBe(7 * DAY_MS);
    expect(memoryExpiryFor("preference", now).getTime() - now.getTime()).toBe(180 * DAY_MS);
    expect(memoryExpiryFor("fact", now).getTime() - now.getTime()).toBe(365 * DAY_MS);
  });
});
