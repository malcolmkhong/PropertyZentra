/**
 * [INPUT]: depends on listing choice matching, Prisma Setting rows and the shared database client
 * [OUTPUT]: exports ValidationResult/PipelineStage/StageStatus contracts, central parsers, ServiceError, serviceErrorBody, withStageStatus, stage-failure recording and pipeline execution helpers
 * [POS]: single central validation contract for routes, services, tools, uploads, workflows and payments; owns the ServiceError hierarchy base and the persisted component-status store used by status collection
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { invalidChoiceMessage, matchChoice } from "@/lib/property/server/listing-fields";

export type PipelineStage =
  | "input" | "auth" | "permission" | "consent"
  | "config" | "quota" | "execution" | "output" | "background" | "storage";

export type StageStatus = "ok" | "disabled" | "misconfigured" | "failing" | "unknown";

export type ValidationFailure = {
  ok: false;
  stage: PipelineStage;
  code: string;
  message: string;
  status: StageStatus;
  httpStatus: number;
};

export type ValidationResult<T> = { ok: true; value: T } | ValidationFailure;

export type ServiceErrorOptions = {
  stage?: PipelineStage;
  code?: string;
  stageStatus?: StageStatus;
  component?: string;
  recordStatus?: boolean;
};

const COMPONENT_BY_CLASS: Record<string, string> = {
  ListingError: "domain:listings",
  ProjectError: "domain:listings",
  AreaError: "domain:listings",
  ContentError: "domain:content",
  EnquiryError: "domain:enquiries",
  LeadError: "domain:enquiries",
  AppointmentError: "domain:appointments",
  AlertError: "domain:alerts",
  SettingsError: "domain:settings",
  UploadError: "storage:r2",
  ModelChoiceError: "ai:provider",
  AssistantProfileError: "ai:provider",
  ModelRefreshError: "ai:provider",
  CreditAdjustError: "payments:credits",
};

function inferComponent(name: string): string | undefined {
  return COMPONENT_BY_CLASS[name];
}

/** A refused operation; `status` is the HTTP status the route answers with. */
export class ServiceError extends Error {
  readonly stage: PipelineStage;
  readonly code?: string;
  readonly stageStatus: StageStatus;
  readonly component?: string;
  readonly recordStatus?: boolean;

  constructor(message: string, readonly status = 400, options: ServiceErrorOptions = {}) {
    super(message);
    this.name = new.target.name;
    this.stage = options.stage ?? "input";
    this.code = options.code;
    this.stageStatus = options.stageStatus ?? (status >= 500 ? "failing" : "misconfigured");
    this.component = options.component ?? inferComponent(new.target.name);
    this.recordStatus = options.recordStatus;
  }
}

export function ok<T>(value: T): ValidationResult<T> {
  return { ok: true, value };
}

/** Standard failure; HTTP status defaults from the stage unless the caller knows the exact answer. */
export function fail(
  stage: PipelineStage,
  code: string,
  message: string,
  status: StageStatus = "misconfigured",
  httpStatus?: number,
): ValidationFailure {
  return { ok: false, stage, code, message, status, httpStatus: httpStatus ?? defaultHttpStatus(stage, status) };
}

function defaultHttpStatus(stage: PipelineStage, status: StageStatus): number {
  if (stage === "auth") return 401;
  if (stage === "permission" || stage === "consent") return 403;
  if (stage === "quota") return 429;
  if (status === "disabled" || status === "misconfigured") return stage === "input" ? 400 : 503;
  if (status === "failing") return 500;
  return 400;
}

/** Run stage checks in order; the first refusal stops every later stage. */
export async function runPipeline<T>(
  stages: (() => Promise<ValidationResult<T>> | ValidationResult<T>)[],
): Promise<ValidationResult<T>> {
  let last: ValidationResult<T> | null = null;
  for (const run of stages) {
    const result = await run();
    if (!result.ok) return result;
    last = result;
  }
  return last ?? fail("execution", "NO_STAGES", "No pipeline stages were run", "failing", 500);
}

/** True for ServiceError across module-instance boundaries. */
export function isServiceError(e: unknown): e is ServiceError {
  return e instanceof ServiceError || (e instanceof Error && typeof (e as Partial<ServiceError>).status === "number" && typeof (e as Partial<ServiceError>).stage === "string");
}

/** HTTP body for a refused operation; unexpected errors return null so the route answers 500. */
export function serviceErrorBody(e: unknown, fallbackComponent?: string): { body: { error: string; code: string; stage: PipelineStage }; status: number } | null {
  if (!isServiceError(e)) return null;
  const component = e.component ?? fallbackComponent;
  const shouldRecord = component && (e.recordStatus ?? (e.status >= 500 || e.stage !== "input"));
  if (shouldRecord) {
    void recordComponentStatus({
      id: component,
      area: areaOfComponent(component),
      label: labelOfComponent(component),
      stage: e.stage,
      status: e.stageStatus,
      code: e.code ?? "INVALID_INPUT",
      message: e.message,
    });
  }
  return { body: { error: e.message, code: e.code ?? "INVALID_INPUT", stage: e.stage }, status: e.status };
}

export function areaOfComponent(component: string): string {
  const [prefix] = component.split(":");
  if (prefix === "ai") return "AI";
  if (prefix === "background") return "Background";
  if (prefix === "payments") return "Payments";
  if (prefix === "storage") return "Storage";
  if (prefix === "scheduler" || prefix === "workflows" || prefix === "jobs") return "Automation";
  if (prefix === "domain") return "Business areas";
  return "Platform";
}

export function labelOfComponent(component: string): string {
  const known: Record<string, string> = {
    "ai:provider": "AI provider configuration",
    "ai:runtime": "AI live replies",
    "scheduler:worker": "Scheduler switch",
    "workflows": "Workflow runs",
    "jobs:retention": "Daily retention jobs",
    "storage:r2": "Cloudflare R2 storage",
    "payments:stripe": "Stripe webhook",
    "payments:ipay88": "iPay88 callback",
    "payments:credits": "Credits ledger",
    "background:chat_memory": "Chat memory consolidation",
    "background:chat_summary": "Chat summary refresh",
    "background:view_counter": "View counters",
    "background:scheduler_bg": "Scheduler background runs",
    "domain:listings": "Listings, projects and areas",
    "domain:content": "Blog, news and sources",
    "domain:enquiries": "Enquiries and leads",
    "domain:appointments": "Appointments and calendar",
    "domain:alerts": "Alerts and saved searches",
    "domain:settings": "Admin settings",
    "domain:memory": "AI memory",
    "domain:knowledge": "Knowledge base",
    "domain:public-api": "Public API",
    "integration:turnstile": "Turnstile protection",
  };
  return known[component] ?? component;
}

// ---------------------------------------------------------------------------
// Parsers (single source; service-utils re-exports them while legacy imports remain)
// ---------------------------------------------------------------------------

export function isBlank(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

export function parseChoice(raw: unknown, allowed: readonly string[], label: string, synonyms: Record<string, string> = {}): string | null {
  if (isBlank(raw)) return null;
  const hit = matchChoice(raw, allowed, synonyms);
  if (!hit) throw new ServiceError(invalidChoiceMessage(label, raw, allowed), 400, { code: "INVALID_CHOICE" });
  return hit;
}

export function tryParseInt(raw: unknown, min: number, max: number): number | null | undefined {
  if (isBlank(raw)) return null;
  const parsed = typeof raw === "number" ? raw : Number(String(raw).trim());
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : undefined;
}

export function parseIntInRange(raw: unknown, min: number, max: number, label: string): number | null {
  const parsed = tryParseInt(raw, min, max);
  if (parsed === undefined) throw new ServiceError(`${label} must be a whole number between ${min} and ${max}`, 400, { code: "OUT_OF_RANGE" });
  return parsed;
}

export function parseNumberInRange(raw: unknown, min: number, max: number, label: string): number | null {
  if (isBlank(raw)) return null;
  const parsed = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw new ServiceError(`${label} must be a number between ${min} and ${max}`, 400, { code: "OUT_OF_RANGE" });
  return parsed;
}

/** true / false / null (blank) / undefined (invalid) — shared by strict parsers and settings validators. */
export function tryParseFlag(raw: unknown): boolean | null | undefined {
  if (isBlank(raw)) return null;
  if (raw === true || raw === 1) return true;
  if (raw === false || raw === 0) return false;
  const text = String(raw).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(text)) return true;
  if (["false", "0", "no", "off"].includes(text)) return false;
  return undefined;
}

export function parseFlag(raw: unknown, label: string): boolean | null {
  const parsed = tryParseFlag(raw);
  if (parsed === undefined) throw new ServiceError(`${label} must be true or false`, 400, { code: "INVALID_FLAG" });
  return parsed;
}

export function toStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  if (typeof raw === "string") return raw.split(",").map((x) => x.trim()).filter(Boolean);
  return [];
}

export function parseNameList(raw: unknown, label: string): string[] {
  if (isBlank(raw)) return [];
  const list = Array.isArray(raw) ? raw.map((x) => String(x).trim()) : typeof raw === "string" ? raw.split(",").map((x) => x.trim()) : null;
  if (!list) throw new ServiceError(`${label} must be a list of names`, 400, { code: "INVALID_LIST" });
  return [...new Set(list.filter(Boolean))];
}

export function tryParseNumber(raw: unknown): number | null | undefined {
  if (isBlank(raw)) return null;
  const parsed = typeof raw === "number" ? raw : Number(String(raw).trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

const TOOL_ARG_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;
const MAX_TOOL_ARGS_BYTES = 64 * 1024;

/** Central boundary check for every AI tool call, before live execution or preflight. */
export function validateToolArgs(raw: unknown): ValidationResult<Record<string, unknown>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fail("input", "INVALID_TOOL_ARGS", "Tool arguments must be an object.", "misconfigured", 400);
  }
  const args = raw as Record<string, unknown>;
  const invalidKey = Object.keys(args).find((key) => !TOOL_ARG_KEY.test(key) || key === "__proto__" || key === "constructor" || key === "prototype");
  if (invalidKey) return fail("input", "INVALID_TOOL_ARG_NAME", `Unknown or unsafe argument name "${invalidKey}".`, "misconfigured", 400);
  let size = 0;
  try {
    size = JSON.stringify(args).length;
  } catch {
    return fail("input", "INVALID_TOOL_ARGS", "Tool arguments must be JSON-serializable.", "misconfigured", 400);
  }
  if (size > MAX_TOOL_ARGS_BYTES) return fail("input", "TOOL_ARGS_TOO_LARGE", `Tool arguments exceed ${MAX_TOOL_ARGS_BYTES} characters.`, "misconfigured", 400);
  return ok(args);
}

export function parseRequiredText(raw: unknown, label: string, max = 500): string {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) throw new ServiceError(`${label} is required`, 400, { code: "REQUIRED_FIELD" });
  if (text.length > max) throw new ServiceError(`${label} must be at most ${max} characters`, 400, { code: "TOO_LONG" });
  return text;
}

// ---------------------------------------------------------------------------
// Persisted component status (Setting "pipelineStatus"; no schema change)
// ---------------------------------------------------------------------------

export const PIPELINE_STATUS_SETTING_KEY = "pipelineStatus";
/** Domain failures older than this stop showing red until another failure is recorded. */
export const FAILURE_WINDOW_MS = 24 * 3600_000;

export type StoredComponentStatus = {
  status: StageStatus;
  stage: PipelineStage;
  code?: string;
  message: string;
  updatedAt: string;
  enabled?: boolean;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  details?: Record<string, string | number | boolean | null>;
};

export type RecordComponentInput = {
  id: string;
  area: string;
  label: string;
  stage: PipelineStage;
  status: StageStatus;
  code?: string;
  message: string;
  enabled?: boolean;
  details?: Record<string, string | number | boolean | null>;
  /** Override the timestamp (tests). */
  at?: string;
};

export type SystemComponent = StoredComponentStatus & {
  id: string;
  area: string;
  label: string;
  link?: string;
};

export type SystemStatusReport = {
  overall: StageStatus;
  checkedAt: string;
  counts: Record<StageStatus, number>;
  components: SystemComponent[];
  ai: import("@/lib/ai/diagnostics").AiConfigurationDiagnostic | null;
  incident: import("@/lib/ai/ai-incident").AiIncident | null;
};

type StoredMap = Record<string, { area: string; label: string } & StoredComponentStatus>;

let statusQueue: Promise<unknown> = Promise.resolve();

async function readStoredMap(): Promise<StoredMap> {
  try {
    const row = await db.setting.findUnique({ where: { key: PIPELINE_STATUS_SETTING_KEY }, select: { value: true } });
    if (!row?.value) return {};
    const parsed = JSON.parse(row.value) as StoredMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** Read all recorded component outcomes. Never throws. */
export async function readComponentStatuses(): Promise<StoredMap> {
  return readStoredMap();
}

/**
 * Record one component outcome. Writes are serialised in this process so concurrent failures do
 * not overwrite each other. Never throws; callers may await for deterministic tests.
 */
export function recordComponentStatus(input: RecordComponentInput): Promise<void> {
  const work = async () => {
    try {
      const map = await readStoredMap();
      const now = input.at ?? new Date().toISOString();
      const previous = map[input.id];
      const next: StoredMap[string] = {
        ...(previous ?? {}),
        area: input.area,
        label: input.label,
        stage: input.stage,
        status: input.status,
        message: input.message.slice(0, 500),
        updatedAt: now,
        ...(input.code ? { code: input.code } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.status === "ok" ? { lastSuccessAt: now } : {}),
        ...(input.status === "failing" || input.status === "misconfigured" ? { lastFailureAt: now } : {}),
        ...(input.details ? { details: input.details } : {}),
      };
      map[input.id] = next;
      await db.setting.upsert({
        where: { key: PIPELINE_STATUS_SETTING_KEY },
        create: { key: PIPELINE_STATUS_SETTING_KEY, value: JSON.stringify(map), group: "system", label: "Pipeline component status (automatic)" },
        update: { value: JSON.stringify(map) },
      });
    } catch {
      // status persistence never breaks the triggering request
    }
  };
  const next = statusQueue.then(work, work);
  statusQueue = next.catch(() => undefined);
  return next;
}
