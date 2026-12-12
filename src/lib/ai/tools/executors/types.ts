/** Tool executor contracts and secret masking. */
export type ActorRole = "ADMIN" | "AGENT" | "USER";

export type ToolContext = {
  userId: string;
  userName: string;
  role: ActorRole;
  /** chat the request came from — background tools post their result there */
  sessionId?: string;
  /**
   * Preflight before an approval is queued: run every lookup and check of the tool,
   * then stop before the first write (see PREFLIGHT_TOOLS in index.ts).
   */
  dryRun?: boolean;
};

export type ToolResult = {
  summary: string; // what the LLM sees (compact, factual)
  data?: unknown; // what the UI renders (cards/tables) — optional
  table?: { columns: string[]; rows: (string | number)[][] };
  images?: { url: string; alt: string }[];
  link?: string; // deep link for the UI ("Open ...")
  /** secret values in this result (e.g. a new API key): shown to the user once, masked in storage and logs */
  secrets?: string[];
  /** the work continues in the background; its result is posted to the chat later */
  running?: boolean;
  /** preflight only (ctx.dryRun): the record the action targets and its current values */
  preview?: PreflightTarget;
};

/** What a preflight found: the record an action would change, as it is now. */
export type PreflightTarget = {
  target?: { label: string; href?: string };
  /** current stored values, keyed like the tool's arguments (for "before → after") */
  before?: Record<string, unknown>;
  notes?: string[];
};

export type ToolArgs = Record<string, unknown>;

const SECRET_MASK = "••••";

/** Replace every occurrence of the given secret strings anywhere inside a JSON-safe value. */
export function maskSecrets<T>(value: T, secrets: string[]): T {
  const list = secrets.filter((s) => typeof s === "string" && s.length >= 4);
  if (list.length === 0 || value === undefined || value === null) return value;
  let json = JSON.stringify(value);
  for (const s of list) {
    const encoded = JSON.stringify(s).slice(1, -1); // as it appears inside a JSON string
    json = json.split(encoded).join(SECRET_MASK);
  }
  return JSON.parse(json) as T;
}

/** Secret argument values of a tool call (per the tool's `secretArgs` declaration). */
export function secretArgValues(args: ToolArgs, secretArgs: string[] | undefined): string[] {
  return (secretArgs ?? []).map((k) => args[k]).filter((v): v is string => typeof v === "string" && v.trim() !== "");
}

export type ExecutorMap = Record<string, (args: ToolArgs, ctx: ToolContext) => Promise<ToolResult>>;
