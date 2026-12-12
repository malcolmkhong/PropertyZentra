/**
 * run-progress (GENUI-DESIGN.md §3.3, §3.6): a copilot (`agent_run`) or workflow run
 * (`workflow_run`) started from the chat — Running → step progress → Done / Partly done / Failed /
 * Cancelled, with the result summary and links. The block is OWNED BY THE RUN
 * ({kind:"run", ref: runRef}): the turn stores it with the reply, then only the run's writer
 * (run-writer.ts, server) changes its props — full snapshots, ordered by rev in the store.
 * Block status: `running` while the run works, `done` for every final outcome (props.phase says
 * which; `error` would remove the block and `cancelled` means a stopped turn). Props come only from
 * the tools' `run_progress` data (executors/automation.ts). Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, type PresentInput, type PresentResult } from "@/lib/genui/types";

export const RUN_PROGRESS_COMPONENT = "run-progress";
/** `ToolResult.data.kind` of agent_run / workflow_run (the data also names the owner: `runRef`). */
export const RUN_DATA_KIND = "run_progress";

export const MAX_RUN_STEPS = 20;
export const MAX_JOURNAL_LINES = 5;
export const JOURNAL_MESSAGE_MAX = 160;

export const RUN_KINDS = ["copilot", "workflow"] as const;
export const RUN_PHASES = ["running", "success", "partial", "failed", "cancelled"] as const;
export const STEP_STATUSES = ["pending", "running", "done", "failed", "skipped"] as const;
export type RunKind = (typeof RUN_KINDS)[number];
export type RunPhase = (typeof RUN_PHASES)[number];
export type StepStatus = (typeof STEP_STATUSES)[number];

const runStep = z.object({
  /** copilot key of the workflow step */
  key: z.string().min(1).max(80),
  /** copilot name */
  label: z.string().min(1).max(120),
  status: z.enum(STEP_STATUSES),
});
export type RunStep = z.infer<typeof runStep>;

const journalLine = z.object({
  ts: z.string().max(40),
  level: z.enum(["INFO", "WARN", "ERROR"]),
  message: z.string().max(JOURNAL_MESSAGE_MAX),
});
export type JournalLine = z.infer<typeof journalLine>;

const runProgressProps = z.object({
  kind: z.enum(RUN_KINDS),
  /** copilot / workflow name */
  name: z.string().min(1).max(120),
  /** the owner ref: workflow run id, or the copilot run token */
  ref: z.string().min(1).max(64),
  /** WorkflowRun id (cancel) */
  runId: z.string().max(64).optional(),
  phase: z.enum(RUN_PHASES),
  startedAt: z.string().max(40),
  finishedAt: z.string().max(40).optional(),
  /** workflow steps in order (copilots have none: their journal is the progress) */
  steps: z.array(runStep).max(MAX_RUN_STEPS),
  /** the latest journal lines */
  journal: z.array(journalLine).max(MAX_JOURNAL_LINES),
  /** items the run produced / reported */
  items: z.number().int().nonnegative().optional(),
  /** the workflow engine's summary ("3 item(s) produced · 4/4 steps ok") */
  summary: z.string().max(400).optional(),
  error: z.string().max(300).optional(),
  /** what the run left in the Approval Center ("2 news article, 1 blog post" / "none") */
  approvals: z.string().max(240).optional(),
  warnings: z.number().int().nonnegative().optional(),
  /** a cancel was requested (the current step finishes first) */
  cancelRequested: z.boolean().optional(),
  /** the reply's language (the run writer writes the fallback in it) */
  lang: z.enum(["en", "zh", "ms"]).optional(),
});
export type RunProgressProps = z.infer<typeof runProgressProps>;

/** The tools' data: the initial props + the owner ref the engine gives the block to. */
const toolData = runProgressProps
  .omit({ kind: true, lang: true })
  .extend({ kind: z.literal(RUN_DATA_KIND), runKind: z.enum(RUN_KINDS), runRef: z.string().min(1).max(64) });

/** `data` of agent_run / workflow_run for these props (executors/automation.ts); `runRef` names the block's owner. */
export function runToolData(props: RunProgressProps): Record<string, unknown> {
  const { kind, lang: _lang, ...rest } = props;
  void _lang;
  return { ...rest, kind: RUN_DATA_KIND, runKind: kind, runRef: props.ref };
}

function presentRun(input: PresentInput): PresentResult<RunProgressProps> {
  const data = toolData.safeParse(input.result?.data);
  if (!data.success) return null;
  const { kind: _kind, runKind, runRef: _runRef, ...rest } = data.data;
  void _kind;
  void _runRef;
  return { props: { ...rest, kind: runKind, lang: input.language } };
}

/** The block status for these props: live while the run works, done for every outcome. */
export function runBlockStatus(props: Pick<RunProgressProps, "phase">): "running" | "done" {
  return props.phase === "running" ? "running" : "done";
}

type RunText = {
  copilot: string; workflow: string;
  phase: Record<RunPhase, string>;
  step: Record<StepStatus, string>;
  stepOf: string; items: string; approvals: string; warnings: string; elapsed: string;
  running: string; runningStep: string; finished: string; failed: string; cancelled: string;
  cancel: string; cancelling: string; cancelFailed: string; openCopilots: string; openWorkflows: string; openApprovals: string; openLogs: string;
  journal: string; started: string; stale: string;
};

/** Chrome text per reader language (journal lines and engine summaries stay as the run wrote them). */
export const RUN_PROGRESS_TEXT: Record<ChatLanguage, RunText> = {
  en: {
    copilot: "Copilot", workflow: "Workflow",
    phase: { running: "Running", success: "Done", partial: "Partly done", failed: "Failed", cancelled: "Cancelled" },
    step: { pending: "Waiting", running: "Running", done: "Done", failed: "Failed", skipped: "Skipped" },
    stepOf: "Step {n} of {total}", items: "{n} item(s)", approvals: "New in the Approval Center: {text}", warnings: "{n} warning(s) / error(s)", elapsed: "{time}",
    running: "{kind} \"{name}\" is running", runningStep: "{kind} \"{name}\" is running — step {n} of {total}: {label}", finished: "{kind} \"{name}\" finished ({phase})", failed: "{kind} \"{name}\" failed", cancelled: "{kind} \"{name}\" was cancelled",
    cancel: "Cancel run", cancelling: "Cancelling after the current step…", cancelFailed: "Could not cancel: {error}",
    openCopilots: "Copilots", openWorkflows: "Workflows", openApprovals: "Approval Center", openLogs: "Logs", journal: "Journal", started: "Started {time}", stale: "No progress reported for a long time — the server may have restarted. Check the run page.",
  },
  zh: {
    copilot: "智能助手", workflow: "工作流",
    phase: { running: "运行中", success: "已完成", partial: "部分完成", failed: "失败", cancelled: "已取消" },
    step: { pending: "等待中", running: "运行中", done: "完成", failed: "失败", skipped: "已跳过" },
    stepOf: "第 {n} 步，共 {total} 步", items: "{n} 项", approvals: "审批中心新增：{text}", warnings: "{n} 个警告/错误", elapsed: "{time}",
    running: "{kind}「{name}」正在运行", runningStep: "{kind}「{name}」正在运行 —— 第 {n}/{total} 步：{label}", finished: "{kind}「{name}」已结束（{phase}）", failed: "{kind}「{name}」运行失败", cancelled: "{kind}「{name}」已取消",
    cancel: "取消运行", cancelling: "当前步骤完成后取消…", cancelFailed: "无法取消：{error}",
    openCopilots: "智能助手", openWorkflows: "工作流", openApprovals: "审批中心", openLogs: "日志", journal: "运行记录", started: "开始于 {time}", stale: "长时间没有新的进度 —— 服务器可能已重启，请到运行页面查看。",
  },
  ms: {
    copilot: "Kopilot", workflow: "Aliran kerja",
    phase: { running: "Sedang berjalan", success: "Selesai", partial: "Sebahagian selesai", failed: "Gagal", cancelled: "Dibatalkan" },
    step: { pending: "Menunggu", running: "Sedang berjalan", done: "Selesai", failed: "Gagal", skipped: "Dilangkau" },
    stepOf: "Langkah {n} daripada {total}", items: "{n} item", approvals: "Baharu di Pusat Kelulusan: {text}", warnings: "{n} amaran / ralat", elapsed: "{time}",
    running: "{kind} \"{name}\" sedang berjalan", runningStep: "{kind} \"{name}\" sedang berjalan — langkah {n} daripada {total}: {label}", finished: "{kind} \"{name}\" selesai ({phase})", failed: "{kind} \"{name}\" gagal", cancelled: "{kind} \"{name}\" dibatalkan",
    cancel: "Batalkan larian", cancelling: "Membatalkan selepas langkah semasa…", cancelFailed: "Tidak dapat membatalkan: {error}",
    openCopilots: "Kopilot", openWorkflows: "Aliran kerja", openApprovals: "Pusat Kelulusan", openLogs: "Log", journal: "Jurnal", started: "Bermula {time}", stale: "Tiada kemajuan dilaporkan untuk masa yang lama — pelayan mungkin telah dimulakan semula. Semak halaman larian.",
  },
};

/** The step being worked on (1-based position) or null. */
export function currentStep(props: Pick<RunProgressProps, "steps">): { n: number; step: RunStep } | null {
  const index = props.steps.findIndex((step) => step.status === "running");
  return index >= 0 ? { n: index + 1, step: props.steps[index] } : null;
}

/** The page of this kind of run. */
export function runPageHref(kind: RunKind): string {
  return kind === "workflow" ? "/admin/workflows" : "/admin/copilots";
}

/** One headline for the run in the reader's language ("Workflow "Daily" is running — step 2 of 4: News research"). */
export function runHeadline(props: RunProgressProps, lang: ChatLanguage): string {
  const text = RUN_PROGRESS_TEXT[lang];
  const values = { kind: text[props.kind], name: props.name, phase: text.phase[props.phase] };
  if (props.phase === "running") {
    const current = currentStep(props);
    return current ? fillText(text.runningStep, { ...values, n: current.n, total: props.steps.length, label: current.step.label }) : fillText(text.running, values);
  }
  if (props.phase === "failed") return fillText(text.failed, values);
  if (props.phase === "cancelled") return fillText(text.cancelled, values);
  return fillText(text.finished, values);
}

const clip = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1)}…`);

export const runProgressSpec = defineComponent<RunProgressProps>({
  id: RUN_PROGRESS_COMPONENT,
  version: 1,
  title: { en: "Run progress", zh: "运行进度", ms: "Kemajuan larian" },
  whenToUse: "A copilot or workflow run started from the chat (agent_run, workflow_run): live steps, then the outcome and links.",
  props: runProgressProps,
  roles: ["ADMIN"],
  sources: [
    { tool: "agent_run", default: true, skeleton: (args) => ({ kind: "copilot", ...(typeof args.key === "string" && args.key ? { name: args.key.slice(0, 120) } : {}) }), present: presentRun },
    { tool: "workflow_run", default: true, skeleton: (args) => { const ref = args.name ?? args.id; return { kind: "workflow", ...(typeof ref === "string" && ref ? { name: ref.slice(0, 120) } : {}) }; }, present: presentRun },
  ],
  actions: {
    open: { kind: "navigate" },
    cancel: { kind: "propose", tool: "run_cancel" },
  },
  variants: {
    narrow: "header (kind · name, phase badge, elapsed), the steps as a vertical list (copilot: the latest journal lines), result line, links wrapping; 44 px touch targets",
    regular: "the same, with items / approvals facts on one line",
    wide: "+ the latest journal lines of a workflow (Expand dialog)",
  },
  limits: { maxItems: MAX_RUN_STEPS, maxBytes: 8 * 1024 },
  fallback(props, lang) {
    const text = RUN_PROGRESS_TEXT[lang];
    const parts = [runHeadline(props, lang)];
    if (props.phase !== "running") {
      if (props.summary) parts.push(props.summary);
      else if (props.items !== undefined) parts.push(fillText(text.items, { n: props.items }));
      if (props.error) parts.push(props.error);
      if (props.approvals) parts.push(fillText(text.approvals, { text: props.approvals }));
    } else if (props.kind === "copilot" && props.journal.length > 0) {
      parts.push(props.journal[props.journal.length - 1].message);
    }
    const stop = lang === "zh" ? "。" : ".";
    const sentences = parts.map((part) => part.trim().replace(/[.。]+$/, "")).filter(Boolean);
    return `${sentences.join(lang === "zh" ? "。" : ". ")}${stop}`;
  },
  replay(props) {
    const done = props.steps.filter((step) => step.status === "done").length;
    const steps = props.steps.length ? `, ${done}/${props.steps.length} steps ok` : "";
    const items = props.items !== undefined ? `, ${props.items} items` : "";
    return clip(`${props.kind} "${props.name}" ${props.phase}${items}${steps}${props.runId ? ` (run ${props.runId})` : ""}`, 160);
  },
});
