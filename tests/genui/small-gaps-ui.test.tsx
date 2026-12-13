/**
 * Dock / admin UI of the small gaps (A:\rq-work\SMALL-GAPS-BRIEF.md): G13 welcome back, G14 friendly
 * outage line + admin incident banner + urgent bell, G15 send wait, G16 roles / labels / focus,
 * G17 reset time, G18 "Deal closed" labels. Render tests only (no browser).
 */
import { afterEach, describe, expect, test } from "bun:test";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { SessionProvider } from "@/lib/auth/client/use-session";
import { DockProvider } from "@/components/chat/dock-context";
import { ChatScroll } from "@/components/chat/chat-scroll";
import { DockComposer } from "@/components/chat/dock-composer";
import { durationUntil, nextMalaysiaMidnight, resetLine } from "@/components/chat/dock-format";
import { FOCUS_SCOPE } from "@/components/chat/dock-styles";
import { sendChatTurn } from "@/components/chat/send-chat-turn";
import { SEND_SPACING_MS } from "@/components/chat/use-dock-turn";
import { ActionCards } from "@/components/chat/action-card";
import { AiIncidentBannerView } from "@/components/admin/ai-incident-banner";
import { URGENT_NOTIFICATION_TYPES, unreadSummary } from "@/components/shared/notifications-bell";
import { followUpsSpec } from "@/components/genui/blocks/follow-ups/spec";
import { View as FollowUpsView } from "@/components/genui/blocks/follow-ups/view";
import { choiceLabel } from "@/components/genui/blocks/action-form/fields";
import { recordListSpec, recordStatusLabel, type RecordListProps } from "@/components/genui/blocks/record-list/spec";
import { View as RecordListView } from "@/components/genui/blocks/record-list/view";
import { DailyBonusDialog, dailyBonusFormError } from "@/app/(admin)/admin/users/_components/daily-bonus-dialog";
import { CHAT_STRINGS, type ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ChatMessage } from "@/components/chat/chat-types";
import { dockContextStub } from "./fixtures/render-context";
import { fixtureInput, presentFixture, renderView, testBlock } from "./fixtures/load";

function inDock(node: ReactElement, extra: { freeResetsAt?: string | null; lang?: ChatLanguage } = {}): string {
  const stub = dockContextStub(extra.lang ?? "en");
  return renderToString(
    <SessionProvider session={{ data: null, status: "unauthenticated" }}>
      <DockProvider value={{ ...stub, ...("freeResetsAt" in extra ? { freeResetsAt: extra.freeResetsAt } : {}) }}>{node}</DockProvider>
    </SessionProvider>,
  );
}

const scroll = (messages: ChatMessage[], welcomeBack: Parameters<typeof ChatScroll>[0]["welcomeBack"] = null) => (
  <ChatScroll messages={messages} liveTurn={null} waitingForReply={false} stopping={false} newestId={null} outcomes={new Map()} greeting="Looking for a home?" starters={["Condos in KLCC"]} onSuggestion={() => {}} welcomeBack={welcomeBack} />
);

describe("G17 reset time", () => {
  test("next Malaysia midnight and the time until it", () => {
    // 2026-12-08 18:40 Malaysia = 10:40 UTC → midnight 2026-12-09 00:00 MYT = 2026-12-08 16:00 UTC
    const now = Date.parse("2026-12-08T10:40:00Z");
    expect(nextMalaysiaMidnight(now)).toBe("2026-12-08T16:00:00.000Z");
    expect(durationUntil("2026-12-08T16:00:00.000Z", now)).toBe("5h 20m");
    expect(durationUntil("2026-12-08T10:45:30Z", now)).toBe("6m");
    expect(resetLine(CHAT_STRINGS.en.resetsAt, null, now)).toBe("Resets at 12:00 am Malaysia time (in 5h 20m)");
    expect(resetLine(CHAT_STRINGS.ms.resetsAt, "2026-12-08T13:00:00Z", now)).toBe("Ditetapkan semula pada 12:00 pagi waktu Malaysia (dalam 2h 20m)");
    // a time in the past (stale) falls back to the next midnight
    expect(resetLine(CHAT_STRINGS.zh.resetsAt, "2026-12-01T16:00:00Z", now)).toBe("马来西亚时间凌晨 12:00 重置（还有 5h 20m）");
  });

  test("the out-of-messages notice says when the daily free messages come back (only with a daily allowance)", () => {
    const notice: ChatMessage = { id: "n1", role: "SYSTEM", content: CHAT_STRINGS.en.insufficientCredits, meta: { notice: "insufficient_credits" }, createdAt: "2026-12-08T10:40:00Z" };
    expect(inDock(scroll([notice]), { freeResetsAt: null })).toContain("Resets at 12:00 am Malaysia time (in ");
    expect(inDock(scroll([notice]))).not.toContain("Resets at");
  });
});

describe("G13 welcome back", () => {
  test("a returning member is offered the last chat or a new one; otherwise the greeting", () => {
    const html = inDock(scroll([], { title: "Condos in Mont Kiara", onContinue: () => {}, onStartNew: () => {} }));
    expect(html).toContain("Welcome back! Pick up where you left off?");
    expect(html).toContain("Continue your last search");
    expect(html).toContain("Condos in Mont Kiara");
    expect(html).toContain("Start new");
    expect(html).toContain('aria-labelledby="dock-welcome-back"');
    expect(html).not.toContain("Looking for a home?");
    const fresh = inDock(scroll([]));
    expect(fresh).toContain("Looking for a home?");
    expect(fresh).toContain('role="group"');
  });
});

describe("G15 send wait", () => {
  test("Send counts down with a spoken label instead of an error", () => {
    const composer = (waitUntil: number | null) => inDock(
      <DockComposer value="hi" onChange={() => {}} onSend={() => {}} onStop={() => {}} sending={false} attachment={null} onAttachment={() => {}} placeholder="Ask" waitUntil={waitUntil} t={CHAT_STRINGS.en} />,
    );
    const waiting = composer(Date.now() + 2_500);
    expect(waiting).toContain('aria-label="Please wait 3 seconds before sending"');
    expect(waiting).toContain("Wait 3s");
    expect(waiting).toContain('aria-disabled="true"');
    expect(waiting).toContain('aria-live="polite"');
    const ready = composer(null);
    expect(ready).toContain('aria-label="Send"');
    expect(ready).not.toContain("Wait ");
    expect(SEND_SPACING_MS).toBe(3_000);
  });
});

describe("G14 / G15 failure codes from the chat API", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });
  const answer = (status: number, body: unknown) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch; };

  test("TOO_FAST carries the wait; AI_UNAVAILABLE and the reset time come through; nothing delivered", async () => {
    answer(429, { error: "Too fast", code: "TOO_FAST", retryAfterMs: 1800 });
    expect(await sendChatTurn({ assistant: "member", message: "hi", language: "en" }, () => {})).toMatchObject({ type: "error", code: "TOO_FAST", retryAfterMs: 1800, delivered: false });
    answer(503, { code: "AI_UNAVAILABLE", cause: "provider_down", error: "…", counted: false });
    expect(await sendChatTurn({ assistant: "member", message: "hi", language: "en" }, () => {})).toMatchObject({ type: "error", code: "AI_UNAVAILABLE", delivered: false });
    answer(402, { code: "INSUFFICIENT_CREDITS", balanceSen: 0, freeResetsAt: "2026-12-08T16:00:00.000Z" });
    expect(await sendChatTurn({ assistant: "member", message: "hi", language: "en" }, () => {})).toMatchObject({ code: "INSUFFICIENT_CREDITS", freeResetsAt: "2026-12-08T16:00:00.000Z" });
  });

  test("the friendly line in the three languages (never the provider's words)", () => {
    expect(CHAT_STRINGS.en.aiBreak).toBe("Our AI assistant is taking a short break. This message didn't count — please try again in a few minutes.");
    expect(CHAT_STRINGS.ms.aiBreak).toContain("tidak dikira");
    expect(CHAT_STRINGS.zh.aiBreak).toContain("不计入");
  });
});

describe("G14 admin banner and urgent notifications", () => {
  test("the banner names the cause, since when, the users affected and where to look", () => {
    const html = renderToString(<AiIncidentBannerView incident={{ id: "i1", cause: "key_rejected", startedAt: "2026-12-08T09:00:00Z", affectedUsers: 7, lastError: "401 invalid key" }} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("The AI provider rejected the API key");
    expect(html).toContain("7 users affected");
    expect(html).toContain('href="/admin/logs"');
    expect(html).toContain('href="/admin/settings#settings-ai-provider"');
    expect(html).toContain("401 invalid key");
    expect(renderToString(<AiIncidentBannerView incident={{ id: "i2", cause: "not_set_up", startedAt: "2026-12-08T09:00:00Z", affectedUsers: 1 }} />)).toContain("1 user affected");
  });

  test("an unread AI incident makes the bell urgent", () => {
    expect(URGENT_NOTIFICATION_TYPES.has("AI_INCIDENT")).toBe(true);
    expect(unreadSummary([{ type: "SYSTEM" }, { type: "AI_INCIDENT" }], 2)).toEqual({ count: 2, urgent: true });
    expect(unreadSummary([{ type: "LISTING" }], 1)).toEqual({ count: 1, urgent: false });
  });
});

describe("G16 roles, labels and focus", () => {
  test("confirmation cards are labelled regions with a live status and can take focus", () => {
    const html = inDock(<ActionCards proposals={[{ approvalId: "ap1", state: "PROPOSED", tool: "property_update", title: "Update listing", needsApproval: false, preview: { changes: [], notes: [] }, createdAt: "2026-12-08T00:00:00Z" }]} />);
    expect(html).toContain('aria-label="Update listing"');
    expect(html).toContain('data-approval-id="ap1"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-live="polite"');
  });

  test("follow-up chips are a labelled group of buttons", () => {
    const props = { chips: ["Show me condos in Bangsar", "What about rent?"] };
    const html = renderView(FollowUpsView, testBlock(followUpsSpec, props));
    expect(html).toContain('role="group"');
    expect(html).toMatch(/aria-label="[^"]+"/);
    expect(html.match(/<button/g)?.length).toBe(2);
  });

  test("plain links and buttons in the dock get a visible focus outline", () => {
    expect(FOCUS_SCOPE).toContain(":focus-visible]:outline-2");
    expect(FOCUS_SCOPE).toContain(":not([data-slot])");
  });
});

describe("G11 extra daily AI messages (admin)", () => {
  test("the form accepts 1–1000 a day, permanently or until a date that is not past", () => {
    expect(dailyBonusFormError("5", "", "2026-12-08")).toBeNull();
    expect(dailyBonusFormError("1000", "2026-12-08", "2026-12-08")).toBeNull();
    expect(dailyBonusFormError("0", "", "2026-12-08")).toContain("1 to 1,000");
    expect(dailyBonusFormError("1001", "", "2026-12-08")).toContain("1 to 1,000");
    expect(dailyBonusFormError("2.5", "", "2026-12-08")).toContain("whole number");
    expect(dailyBonusFormError("5", "2026-12-07", "2026-12-08")).toBe("The end date cannot be in the past.");
  });

  test("closed (no member chosen) it renders nothing", () => {
    expect(renderToString(<DailyBonusDialog member={null} onOpenChange={() => {}} />)).toBe("");
  });
});

describe("G18 lead labels", () => {
  test("CONVERTED reads 'Deal closed' in forms, rows and copy text", () => {
    expect(choiceLabel("CONVERTED")).toBe("Deal closed");
    expect(recordStatusLabel("lead", "CONVERTED")).toBe("Deal closed");
    expect(recordStatusLabel("viewing", "SCHEDULED")).toBe("Scheduled");
    const leads = presentFixture<RecordListProps>(recordListSpec, fixtureInput("leads_list"))!.props;
    const converted = { ...leads, rows: [{ ...leads.rows[0], status: "CONVERTED" }] };
    expect(renderView(RecordListView, testBlock(recordListSpec, converted), { role: "AGENT" })).toContain("Deal closed");
    expect(recordListSpec.fallback(converted, "en")).toContain("Deal closed");
  });
});
