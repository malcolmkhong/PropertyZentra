/** Workflows manager types, option lists and small pure helpers. */
import type { SelectOption } from "@/components/shared/select-with-custom";

export type RunRow = {
  id: string;
  status: string;
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  itemsCreated: number;
  summary: string | null;
  error: string | null;
};

export type WorkflowRow = {
  id: string;
  name: string;
  description: string | null;
  trigger: string;
  intervalMinutes: number | null;
  status: string;
  requireApproval: boolean;
  timeoutMinutes: number;
  maxRetries: number;
  steps: string;
  sourceNames: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
  /** Latest 5 runs only — use `_count.runs` for the total. */
  runs: RunRow[];
  _count: { runs: number };
};

export const RUN_STATUS_BADGE: Record<string, string> = {
  RUNNING: "border-bronze-100 bg-bronze-50 text-bronze-dark animate-pulse",
  SUCCESS: "border-transparent bg-emerald-700 text-white",
  FAILED: "border-transparent bg-destructive text-white",
  PARTIAL: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  CANCELLED: "border-muted bg-muted text-muted-foreground",
};

/** Schedule interval in words, e.g. 120 → "every 2 hours". */
export function humanInterval(minutes: number): string {
  if (minutes % 1440 === 0) { const days = minutes / 1440; return `every ${days} day${days > 1 ? "s" : ""}`; }
  if (minutes % 60 === 0) { const hours = minutes / 60; return `every ${hours} hour${hours > 1 ? "s" : ""}`; }
  return `every ${minutes} minute${minutes > 1 ? "s" : ""}`;
}

/** Preset schedule intervals (minutes) — custom minute values remain possible via the escape hatch. */
export const INTERVAL_PRESETS: SelectOption[] = [
  { value: "15", label: "Every 15 minutes", hint: "high-frequency monitoring" },
  { value: "30", label: "Every 30 minutes", hint: "frequent updates" },
  { value: "60", label: "Hourly", hint: "common for news digests" },
  { value: "120", label: "Every 2 hours", hint: "default" },
  { value: "360", label: "Every 6 hours", hint: "≈4 runs a day" },
  { value: "720", label: "Every 12 hours", hint: "twice a day" },
  { value: "1440", label: "Daily", hint: "once a day — economical" },
  { value: "2880", label: "Every 2 days" },
  { value: "10080", label: "Weekly", hint: "weekly summary runs" }, // 10080 = the API maximum (lib/services/workflows.ts)
];

/** Preset run timeouts (minutes) — a run exceeding it is stopped and marked failed. */
export const TIMEOUT_PRESETS: SelectOption[] = [
  { value: "5", label: "5 minutes", hint: "short single-step runs" },
  { value: "10", label: "10 minutes", hint: "default" },
  { value: "15", label: "15 minutes" },
  { value: "20", label: "20 minutes" },
  { value: "30", label: "30 minutes" },
  { value: "45", label: "45 minutes" },
  { value: "60", label: "1 hour", hint: "multi-step pipelines" },
  { value: "90", label: "90 minutes" },
  { value: "120", label: "2 hours" },
  { value: "240", label: "4 hours", hint: "maximum allowed" },
];

/** Preset retry counts — a failed step is re-attempted up to N times. */
export const RETRY_OPTIONS: { value: string; label: string }[] = [
  { value: "0", label: "0 — no retries, fail fast" },
  { value: "1", label: "1 retry (default)" },
  { value: "2", label: "2 retries" },
  { value: "3", label: "3 retries" },
  { value: "5", label: "5 retries" },
  { value: "10", label: "10 retries — maximum" },
];

/** Run duration in words, e.g. 83000 → "1m 23s". */
export function humanDuration(ms: number | null): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.round((ms % 60000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

/** `list` with `value` added (once, at the end) or removed — keeps the click order of the steps builder. */
export function toggleInList(list: string[], value: string, include: boolean): string[] {
  if (!include) return list.filter((item) => item !== value);
  return list.includes(value) ? list : [...list, value];
}

export type FormState = {
  name: string; description: string; trigger: string; intervalMinutes: string;
  status: string; requireApproval: boolean; timeoutMinutes: string; maxRetries: string;
};

export const EMPTY_FORM: FormState = {
  name: "", description: "", trigger: "MANUAL", intervalMinutes: "120",
  status: "ACTIVE", requireApproval: true, timeoutMinutes: "10", maxRetries: "1",
};

export function formFromRow(row: WorkflowRow): FormState {
  return {
    name: row.name,
    description: row.description ?? "",
    trigger: row.trigger,
    intervalMinutes: row.intervalMinutes ? String(row.intervalMinutes) : "120",
    status: row.status,
    requireApproval: row.requireApproval,
    timeoutMinutes: String(row.timeoutMinutes),
    maxRetries: String(row.maxRetries),
  };
}
