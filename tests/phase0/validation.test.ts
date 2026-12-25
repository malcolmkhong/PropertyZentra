/// <reference types="bun-types" />
/**
 * [INPUT]: pure central validation parsers, contracts and error mapping; no database or network
 * [OUTPUT]: proves parser rules, pipeline short-circuiting, tool argument boundary and central error mapping
 * [POS]: contract test for src/lib/core/validation.ts
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { describe, expect, test } from "bun:test";
import { executeAuthorizedTool } from "@/lib/ai/tools/executors";
import type { ToolAuthorization } from "@/lib/ai/policy";
import {
  ServiceError,
  fail,
  isBlank,
  ok,
  parseChoice,
  parseFlag,
  parseIntInRange,
  parseNameList,
  parseNumberInRange,
  runPipeline,
  serviceErrorBody,
  tryParseFlag,
  tryParseInt,
  validateToolArgs,
} from "@/lib/core/validation";

describe("central validation parsers", () => {
  test("blank detection covers null, undefined and whitespace", () => {
    expect(isBlank(null)).toBe(true);
    expect(isBlank(undefined)).toBe(true);
    expect(isBlank("  ")).toBe(true);
    expect(isBlank(0)).toBe(false);
  });

  test("choice parser accepts stored codes and synonyms and refuses invalid values", () => {
    expect(parseChoice("semi detached", ["SEMI_DETACHED"], "type")).toBe("SEMI_DETACHED");
    expect(parseChoice("", ["SEMI_DETACHED"], "type")).toBeNull();
    expect(() => parseChoice("castle", ["SEMI_DETACHED"], "type")).toThrow(ServiceError);
  });

  test("number parsers enforce whole numbers, fractions and ranges", () => {
    expect(tryParseInt("12", 1, 20)).toBe(12);
    expect(tryParseInt("12.5", 1, 20)).toBeUndefined();
    expect(parseIntInRange("20", 1, 20, "limit")).toBe(20);
    expect(() => parseIntInRange("21", 1, 20, "limit")).toThrow("whole number");
    expect(parseNumberInRange("2.5", 0, 5, "reliability")).toBe(2.5);
    expect(() => parseNumberInRange("NaN", 0, 5, "reliability")).toThrow("number between");
  });

  test("flag and name-list parsers share strict rules", () => {
    expect(tryParseFlag("false")).toBe(false);
    expect(tryParseFlag("maybe")).toBeUndefined();
    expect(parseFlag("on", "enabled")).toBe(true);
    expect(() => parseFlag("maybe", "enabled")).toThrow("true or false");
    expect(parseNameList("One, two, One", "names")).toEqual(["One", "two"]);
  });
});

describe("pipeline and tool boundaries", () => {
  test("runPipeline stops at the first failed stage", async () => {
    const visited: string[] = [];
    const result = await runPipeline([
      () => { visited.push("input"); return ok(1); },
      () => { visited.push("config"); return fail("config", "AI_NOT_READY", "Not ready", "misconfigured", 503); },
      () => { visited.push("execution"); return ok(3); },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.stage).toBe("config");
      expect(result.httpStatus).toBe(503);
    }
    expect(visited).toEqual(["input", "config"]);
  });

  test("tool argument boundary refuses non-objects, unsafe names and oversized payloads", () => {
    expect(validateToolArgs(null).ok).toBe(false);
    expect(validateToolArgs({ constructor: 1 }).ok).toBe(false);
    expect(validateToolArgs({ "bad-key": 1 }).ok).toBe(false);
    expect(validateToolArgs({ query: "x".repeat(70_000) }).ok).toBe(false);
    const valid = validateToolArgs({ query: "Cheras", limit: 5 });
    expect(valid.ok).toBe(true);
  });

  test("authorized tool dispatch rejects unsafe arguments before the executor runs", async () => {
    const authorization = { ok: true, tool: { name: "property_search" }, policy: { actorRole: "USER" } } as unknown as Extract<ToolAuthorization, { ok: true }>;
    let caught: unknown;
    try {
      await executeAuthorizedTool(authorization, { "bad-key": "x" } as never, { userId: "u1", userName: "Test", role: "USER" });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ServiceError);
    expect((caught as ServiceError).code).toBe("INVALID_TOOL_ARG_NAME");
    expect((caught as ServiceError).status).toBe(400);
  });

  test("central error mapping keeps status, code and stage", () => {
    const mapped = serviceErrorBody(new ServiceError("Invalid limit", 400, { code: "OUT_OF_RANGE", stage: "input" }));
    expect(mapped).toEqual({
      body: { error: "Invalid limit", code: "OUT_OF_RANGE", stage: "input" },
      status: 400,
    });
    expect(serviceErrorBody(new Error("plain"))).toBeNull();
  });
});
