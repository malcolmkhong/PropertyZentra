/**
 * run-progress (GENUI-DESIGN.md §3.3, §3.6): presenter over the real agent_run / workflow_run
 * results (fixtures captured from the executors on a DB copy), the pure progress reducers, the
 * fallbacks per language, the view, and the run's block writer (ownership by the run, full
 * snapshots, throttling, "block not stored yet" retries, final write last, never throwing).
 */
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { runProgressSpec, runBlockStatus, runToolData, RUN_DATA_KIND, type RunProgressProps } from "@/components/genui/blocks/run-progress/spec";
import { copilotStart, finishedRun, journalOf, phaseOfWorkflowStatus, withCancelRequested, withJournal, withWorkflowProgress, workflowStart } from "@/components/genui/blocks/run-progress/progress";
import { closeRunBlock, createRunBlockWriter, runBlockChange, type RunWriterDeps } from "@/components/genui/blocks/run-progress/run-writer";
import { View, Skeleton, formatElapsed } from "@/components/genui/blocks/run-progress/view";
import type { BlockChange } from "@/lib/genui/store";
import type { PresentInput, StoredBlock } from "@/lib/genui/types";
import { fixtureInput } from "./fixtures/load";
import { withBlockProviders } from "./fixtures/render-context";

const STARTED = new Date("2026-12-07T13:00:00.000Z");

const workflow = () =>
  workflowStart({ runId: "run_1", name: "Daily market", startedAt: STARTED, steps: [{ key: "news_research", label: "News research" }, { key: "market_research", label: "Market research" }, { key: "fact_checker", label: "" }] });

function presentFixture(name: string, language: PresentInput["language"] = "en") {
  const fixture = fixtureInput(name, language);
  const source = runProgressSpec.sources.find((s) => s.tool === fixture.tool)!;
  return { fixture, out: source.present(fixture, {}) };
}

describe("run-progress presenter", () => {
  test("agent_run result → copilot props owned by the run token", () => {
    const { fixture, out } = presentFixture("agent_run", "zh");
    const data = fixture.result!.data as { kind: string; runRef: string };
    expect(fixture.result!.running).toBe(true);
    expect(data.kind).toBe(RUN_DATA_KIND);
    expect(out).not.toBeNull();
    const props = runProgressSpec.props.parse(out!.props);
    expect(props.kind).toBe("copilot");
    expect(props.ref).toBe(data.runRef);
    expect(props.phase).toBe("running");
    expect(props.lang).toBe("zh");
    expect(runBlockStatus(props)).toBe("running");
  });

  test("workflow_run result → workflow props with its steps and run id", () => {
    const { fixture, out } = presentFixture("workflow_run");
    const props = runProgressSpec.props.parse(out!.props);
    const data = fixture.result!.data as { runRef: string };
    expect(props.kind).toBe("workflow");
    expect(props.runId).toBe(data.runRef);
    expect(props.ref).toBe(data.runRef);
    expect(props.steps.length).toBeGreaterThan(0);
  });

  test("data without the run marker or owner → no block", () => {
    const source = runProgressSpec.sources[0];
    const base: PresentInput = { tool: "agent_run", args: {}, role: "ADMIN", outcome: "EXECUTED", language: "en" };
    expect(source.present({ ...base, result: { summary: "started", running: true } }, {})).toBeNull();
    const { runRef: _r, ...noRef } = runToolData(copilotStart({ ref: "cop_1", name: "News", startedAt: STARTED })) as Record<string, unknown>;
    void _r;
    expect(source.present({ ...base, result: { summary: "", data: noRef } }, {})).toBeNull();
    expect(source.present({ ...base, result: { summary: "", data: { kind: "records", rows: [] } } }, {})).toBeNull();
  });

  test("runToolData round-trips through the presenter", () => {
    const props = withWorkflowProgress(workflow(), { steps: [{ state: "done" }, { state: "running" }, { state: "pending" }], items: 2, logs: [] });
    const out = runProgressSpec.sources[1].present({ tool: "workflow_run", args: {}, role: "ADMIN", outcome: "EXECUTED", language: "ms", result: { summary: "", data: runToolData(props), running: true } }, {});
    expect(out?.props).toEqual({ ...props, lang: "ms" });
  });

  test("skeleton names the copilot / workflow from the args", () => {
    expect(runProgressSpec.sources[0].skeleton!({ key: "news_research" }, {})).toEqual({ kind: "copilot", name: "news_research" });
    expect(runProgressSpec.sources[1].skeleton!({ id: "wf_1" }, {})).toEqual({ kind: "workflow", name: "wf_1" });
  });
});

describe("run-progress reducers", () => {
  test("workflow steps move pending → running → done / failed, journal keeps the latest lines", () => {
    const logs = Array.from({ length: 8 }, (_, i) => ({ ts: STARTED.toISOString(), level: "INFO" as const, message: `line ${i}` }));
    const props = withWorkflowProgress(workflow(), { steps: [{ state: "done" }, { state: "failed" }, { state: "running" }], items: 3, logs });
    expect(props.steps.map((s) => s.status)).toEqual(["done", "failed", "running"]);
    expect(props.steps[2].label).toBe("fact_checker");
    expect(props.items).toBe(3);
    expect(props.journal.map((l) => l.message)).toEqual(["line 3", "line 4", "line 5", "line 6", "line 7"]);
  });

  test("journal lines are clipped and whitespace-collapsed", () => {
    const [line] = journalOf([{ ts: "t", level: "WARN", message: `  a\n\nb ${"x".repeat(300)}` }]);
    expect(line.message.startsWith("a b x")).toBe(true);
    expect(line.message.length).toBe(160);
  });

  test("final outcome settles open steps; progress after the end is ignored", () => {
    const live = withWorkflowProgress(workflow(), { steps: [{ state: "done" }, { state: "running" }, { state: "pending" }], items: 1, logs: [] });
    const cancelled = finishedRun(withCancelRequested(live), { phase: "cancelled", finishedAt: new Date("2026-12-07T13:05:00.000Z"), summary: "1 item(s) produced · cancelled after 2/3 steps (1 ok)" });
    expect(cancelled.steps.map((s) => s.status)).toEqual(["done", "skipped", "skipped"]);
    expect(cancelled.cancelRequested).toBeUndefined();
    expect(runBlockStatus(cancelled)).toBe("done");
    expect(withWorkflowProgress(cancelled, { steps: [{ state: "running" }], items: 9, logs: [] })).toBe(cancelled);
    expect(withJournal(cancelled, [{ ts: "t", level: "INFO", message: "late" }])).toBe(cancelled);
    expect(finishedRun(live, { phase: "failed", finishedAt: STARTED }).steps.map((s) => s.status)).toEqual(["done", "failed", "skipped"]);
    expect(finishedRun(live, { phase: "success", finishedAt: STARTED }).steps.map((s) => s.status)).toEqual(["done", "done", "done"]);
  });

  test("WorkflowRun status → phase", () => {
    expect(["SUCCESS", "PARTIAL", "FAILED", "CANCELLED", "???"].map(phaseOfWorkflowStatus)).toEqual(["success", "partial", "failed", "cancelled", "failed"]);
  });
});

describe("run-progress text", () => {
  const live = withWorkflowProgress(workflow(), { steps: [{ state: "done" }, { state: "running" }, { state: "pending" }], items: 1, logs: [] });
  const done = finishedRun(live, { phase: "partial", finishedAt: STARTED, items: 4, summary: "4 item(s) produced · 2/3 steps ok", error: "fact_checker: AI provider not set up", approvals: "2 news article", warnings: 1 });

  test("fallbacks in en / zh / ms, running and finished", () => {
    expect(runProgressSpec.fallback(live, "en")).toBe('Workflow "Daily market" is running — step 2 of 3: Market research.');
    expect(runProgressSpec.fallback(done, "en")).toBe('Workflow "Daily market" finished (Partly done). 4 item(s) produced · 2/3 steps ok. fact_checker: AI provider not set up. New in the Approval Center: 2 news article.');
    expect(runProgressSpec.fallback(done, "zh")).toContain("工作流「Daily market」已结束（部分完成）");
    expect(runProgressSpec.fallback(done, "ms")).toContain("Aliran kerja \"Daily market\" selesai (Sebahagian selesai)");
    const copilot = withJournal(copilotStart({ ref: "cop_1", name: "News research", startedAt: STARTED }), [{ ts: "t", level: "INFO", message: "3 result(s) via web." }]);
    expect(runProgressSpec.fallback(copilot, "en")).toBe('Copilot "News research" is running. 3 result(s) via web.');
    const failed = finishedRun(copilot, { phase: "failed", finishedAt: STARTED, error: "AI provider not set up." });
    expect(runProgressSpec.fallback(failed, "en")).toBe('Copilot "News research" failed. AI provider not set up.');
  });

  test("replay stays short", () => {
    expect(runProgressSpec.replay(done, null)).toBe('workflow "Daily market" partial, 4 items, 1/3 steps ok (run run_1)');
    expect(runProgressSpec.replay({ ...done, name: "x".repeat(120) }, null).length).toBeLessThanOrEqual(160);
  });

  test("elapsed time format", () => {
    expect([0, 45_000, 185_000, 4_320_000].map(formatElapsed)).toEqual(["0s", "45s", "3m 05s", "1h 12m"]);
  });
});

describe("run-progress view", () => {
  const block = (props: RunProgressProps) => ({ id: "blk_run", alias: "b1", component: "run-progress", version: 1, rev: 3, seq: 0, status: runBlockStatus(props), owner: { kind: "run" as const, ref: props.ref }, props, fallback: "" });
  const render = (props: RunProgressProps, readOnly = false, expanded = false) =>
    renderToString(withBlockProviders(createElement(View, { block: block(props), props, state: null, lang: "en", role: "ADMIN", expanded, readOnly, onAction: async () => ({ ok: true as const }) }), "en", "ADMIN"));

  test("running workflow: steps, current step, cancel button only when not read-only", () => {
    const live = withWorkflowProgress(workflow(), { steps: [{ state: "done" }, { state: "running" }, { state: "pending" }], items: 1, logs: [] });
    const html = render(live);
    for (const text of ["Daily market", "Running", "Step 2 of 3", "Market research", "Cancel run", "/admin/workflows"]) expect(html).toContain(text);
    expect(render(live, true)).not.toContain("Cancel run");
    expect(render(withCancelRequested(live))).toContain("Cancelling after the current step");
  });

  test("finished copilot: outcome, approvals and links; skeleton renders", () => {
    const copilot = finishedRun(copilotStart({ ref: "cop_1", name: "News research", startedAt: STARTED }), { phase: "success", finishedAt: new Date("2026-12-07T13:02:05.000Z"), items: 3, approvals: "3 news article", warnings: 0, logs: [{ ts: "t", level: "INFO", message: "Agent finished: 3 item(s) produced" }] });
    const html = render(copilot);
    for (const text of ["Done", "3 item(s)", "New in the Approval Center: 3 news article", "/admin/approvals", "/admin/logs", "2m 05s", "Agent finished"]) expect(html).toContain(text);
    expect(html).not.toContain("Cancel run");
    expect(() => renderToString(createElement(Skeleton, { props: { kind: "workflow", name: "Daily" }, lang: "zh" }))).not.toThrow();
  });
});

// ---------------------------------------------------------------- the run's block writer

type FakeBlock = Pick<StoredBlock, "id" | "props" | "status" | "fallback" | "rev">;

/** A fake store + clock: `stored` becomes the run's block once `storeAt` writes were attempted. */
function fakeDeps(options: { storeAfter?: number; fail?: number; lang?: string; waitForBlockMs?: number } = {}) {
  let clock = 0;
  let attempts = 0;
  const writes: BlockChange[] = [];
  let stored: FakeBlock | null = null;
  const deps: RunWriterDeps = {
    async write(_ref, change) {
      attempts++;
      if (options.fail && attempts <= options.fail) throw new Error("db down");
      if (!stored && attempts > (options.storeAfter ?? 0)) stored = { id: "blk_run", props: { lang: options.lang ?? "en" }, status: "running", fallback: "", rev: 1 };
      if (!stored) return [];
      const next = change(stored as StoredBlock);
      if (!next) return [];
      writes.push(next);
      stored = { ...stored, props: next.props ?? stored.props, status: next.status ?? stored.status, fallback: next.fallback ?? stored.fallback, rev: stored.rev + 1 };
      return [stored.id];
    },
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
      await Promise.resolve();
    },
    throttleMs: 1_500,
    retryMs: 1_000,
    maxRetryMs: 8_000,
    waitForBlockMs: options.waitForBlockMs ?? 60_000,
  };
  return { deps, writes, attempts: () => attempts, stored: () => stored, tick: (ms: number) => (clock += ms) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("run block writer", () => {
  test("waits for the stored block, then writes the latest full snapshot in the reply's language", async () => {
    const fake = fakeDeps({ storeAfter: 3, lang: "zh" });
    const writer = createRunBlockWriter("run_w1", workflow(), fake.deps);
    writer.progress((p) => withWorkflowProgress(p, { steps: [{ state: "running" }, { state: "pending" }, { state: "pending" }], items: 0, logs: [] }));
    writer.progress((p) => withWorkflowProgress(p, { steps: [{ state: "done" }, { state: "running" }, { state: "pending" }], items: 2, logs: [] }));
    await settle();
    expect(fake.attempts()).toBe(4);
    expect(fake.writes).toHaveLength(1);
    const props = fake.writes[0].props as RunProgressProps;
    expect(props.steps.map((s) => s.status)).toEqual(["done", "running", "pending"]);
    expect(props.lang).toBe("zh");
    expect(fake.writes[0].status).toBe("running");
    expect(fake.writes[0].fallback).toContain("第 2/3 步");
  });

  test("final snapshot is written last and settles finish() with the block id; later progress is ignored", async () => {
    const fake = fakeDeps();
    const writer = createRunBlockWriter("run_w2", workflow(), fake.deps);
    writer.progress((p) => withWorkflowProgress(p, { steps: [{ state: "running" }, { state: "pending" }, { state: "pending" }], items: 0, logs: [] }));
    const id = await writer.finish((p) => finishedRun(p, { phase: "success", finishedAt: STARTED, items: 5 }));
    writer.progress((p) => withWorkflowProgress(p, { steps: [{ state: "running" }], items: 99, logs: [] }));
    await settle();
    expect(id).toBe("blk_run");
    const last = fake.writes[fake.writes.length - 1];
    expect(last.status).toBe("done");
    expect((last.props as RunProgressProps).phase).toBe("success");
    expect((fake.stored()!.props as RunProgressProps).items).toBe(5);
    expect(await writer.finish((p) => ({ ...p, items: 1 }))).toBe("blk_run");
  });

  test("progress is throttled and coalesced", async () => {
    const fake = fakeDeps();
    const writer = createRunBlockWriter("run_w3", copilotStart({ ref: "run_w3", name: "News", startedAt: STARTED }), fake.deps);
    const logs: { ts: string; level: "INFO"; message: string }[] = [];
    for (let i = 0; i < 20; i++) {
      logs.push({ ts: "t", level: "INFO", message: `line ${i}` });
      writer.progress((p) => withJournal(p, logs));
    }
    await settle();
    expect(fake.writes.length).toBeLessThanOrEqual(2);
    expect((fake.stored()!.props as RunProgressProps).journal.at(-1)?.message).toBe("line 19");
  });

  test("no block ever (approved-card run, stopped turn): gives up at the deadline, finish() resolves null, nothing throws", async () => {
    const fake = fakeDeps({ storeAfter: Number.POSITIVE_INFINITY, waitForBlockMs: 10_000 });
    const writer = createRunBlockWriter("run_w4", workflow(), fake.deps);
    writer.progress((p) => withCancelRequested(p));
    await settle();
    const tries = fake.attempts();
    expect(tries).toBeGreaterThan(1);
    expect(tries).toBeLessThan(10);
    writer.progress((p) => withCancelRequested(p));
    expect(await writer.finish((p) => finishedRun(p, { phase: "failed", finishedAt: STARTED }))).toBeNull();
    expect(fake.attempts()).toBe(tries);
  });

  test("a failing store never throws into the run and is retried", async () => {
    const fake = fakeDeps({ fail: 2 });
    const writer = createRunBlockWriter("run_w5", workflow(), fake.deps);
    expect(() => writer.progress(() => { throw new Error("bad update"); })).not.toThrow();
    // finish() settles after the first final attempt (failed: null); the writer keeps retrying in the background
    expect(await writer.finish((p) => finishedRun(p, { phase: "success", finishedAt: STARTED }))).toBeNull();
    await settle();
    expect(fake.attempts()).toBe(3);
    expect((fake.stored()!.props as RunProgressProps).phase).toBe("success");
  });

  test("closeRunBlock closes a stale running block from its stored props; change keeps the stored language", async () => {
    const fake = fakeDeps({ lang: "ms" });
    const live = workflow();
    await createRunBlockWriter("run_w6", live, fake.deps).finish((p) => p); // stores the running snapshot
    await closeRunBlock("run_w6", { phase: "cancelled", finishedAt: STARTED, summary: "Cancelled (stale run)" }, fake.deps);
    const props = fake.stored()!.props as RunProgressProps;
    expect(props.phase).toBe("cancelled");
    expect(fake.stored()!.status).toBe("done");
    expect(fake.stored()!.fallback).toContain("dibatalkan");
    expect(runBlockChange(live, { props: { lang: "xx" } }).fallback).toContain("is running");
  });
});
