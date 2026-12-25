/// <reference types="bun-types" />
import { describe, expect, test } from "bun:test";
import { hasDurableMemorySignal, shouldExtractImplicitMemory } from "@/features/memory/extraction-gate";
import {
  AUTOMATIC_SUMMARY_REFRESH_MESSAGES,
  countNewEligibleMessages,
  shouldRefreshSummaryAutomatically,
  summaryMayBeDueAfterTurn,
} from "@/features/chat-summary/cadence";

describe("chat post-turn background gates", () => {
  test("skips provider memory extraction for greetings and transient questions", () => {
    expect(shouldExtractImplicitMemory("hi")).toBe(false);
    expect(shouldExtractImplicitMemory("What is the price of this condo?")).toBe(false);
    expect(shouldExtractImplicitMemory("Show me condos in Cheras")).toBe(false);
  });

  test("keeps provider memory extraction for durable user signals", () => {
    expect(shouldExtractImplicitMemory("I prefer Cheras")).toBe(true);
    expect(shouldExtractImplicitMemory("My budget is RM 650,000")).toBe(true);
    expect(shouldExtractImplicitMemory("Actually make that RM 700k")).toBe(true);
    expect(shouldExtractImplicitMemory("Call me Ali")).toBe(true);
  });

  test("refreshes an automatic summary only after enough new eligible messages", () => {
    const messages = Array.from({ length: 20 }, (_, index) => ({
      id: `m${index}`,
      role: index % 2 === 0 ? "USER" : "ASSISTANT",
    }));
    expect(AUTOMATIC_SUMMARY_REFRESH_MESSAGES).toBe(10);
    expect(countNewEligibleMessages(messages, "m9")).toBe(10);
    expect(shouldRefreshSummaryAutomatically(messages, "m9")).toBe(true);
    expect(countNewEligibleMessages(messages, "m10")).toBe(9);
    expect(shouldRefreshSummaryAutomatically(messages, "m10")).toBe(false);
    expect(shouldRefreshSummaryAutomatically(messages, "m19")).toBe(false);
    expect(shouldRefreshSummaryAutomatically(messages, null)).toBe(true);
    expect(shouldRefreshSummaryAutomatically(messages, "outside-window")).toBe(true);
  });

  test("classifies turns that can create memory work after the reply", () => {
    expect(hasDurableMemorySignal("hi")).toBe(false);
    expect(hasDurableMemorySignal("What is the price of this condo?")).toBe(false);
    expect(hasDurableMemorySignal("Please remember that my budget is RM 650,000")).toBe(true);
    expect(hasDurableMemorySignal("Remember that budget is RM 650,000")).toBe(true);
    expect(hasDurableMemorySignal("I prefer Cheras")).toBe(true);
  });

  test("predicts automatic summary cadence after the pending user and assistant messages", () => {
    const history = Array.from({ length: 8 }, (_, index) => ({
      id: `h${index}`,
      role: index % 2 === 0 ? "USER" : "ASSISTANT",
    }));
    expect(summaryMayBeDueAfterTurn(history, null)).toBe(true);
    expect(summaryMayBeDueAfterTurn(history.slice(0, 7), null)).toBe(false);
    const longer = Array.from({ length: 20 }, (_, index) => ({
      id: `m${index}`,
      role: index % 2 === 0 ? "USER" : "ASSISTANT",
    }));
    expect(summaryMayBeDueAfterTurn(longer, "m15")).toBe(false);
    expect(summaryMayBeDueAfterTurn(longer, "m9")).toBe(true);
    expect(summaryMayBeDueAfterTurn(longer, "outside-window")).toBe(true);
  });
});
