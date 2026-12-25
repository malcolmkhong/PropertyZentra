/**
 * Assistant profiles store — one Setting row `aiAssistants` (group ai), written with the defaults on
 * first read (DESIGN F2/F3). Saves come only from the admin Assistants page (the AI has no tool for
 * it): validated field by field, every save leaves an AUDIT row (who, which assistant, which fields).
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { readCreditExemptRoles } from "@/lib/payments/credits";
import { toolsForRole } from "@/lib/ai/tools/catalog";
import { DEFAULT_MATRIX, MATRIX_SETTING_KEY, parseMatrix } from "@/lib/ai/permission-catalog";
import { ServiceError, type ServiceActor } from "@/lib/services/service-utils";
import { assistantUsage30d, typicalReplyTokens } from "./billing";
import { isToolOnByDefault, reachableToolNames } from "./defaults";
import { listModelChoices, platformModelRef } from "./models";
import { parseAssistants, toProfile, validateProfilePatch } from "./profiles";
import {
  ASSISTANT_ACTOR_ROLE,
  ASSISTANT_KEYS,
  ASSISTANTS_SETTING_KEY,
  type AdminAssistantView,
  type AdminAssistantsResponse,
  type AssistantFieldError,
  type AssistantKey,
  type AssistantProfile,
  type AssistantsFile,
} from "./types";

/** A refused profile save (HTTP 400) with the field messages for the form. */
export class AssistantProfileError extends ServiceError {
  constructor(readonly errors: AssistantFieldError[]) {
    super(errors.map((error) => error.message).join(" · ") || "Invalid assistant settings", 400, { component: "ai:provider" });
  }
}

async function writeFile(file: AssistantsFile): Promise<void> {
  const value = JSON.stringify(file);
  await db.setting.upsert({
    where: { key: ASSISTANTS_SETTING_KEY },
    update: { value },
    create: { key: ASSISTANTS_SETTING_KEY, value, group: "ai", label: "AI assistants (managed on the Assistants page)" },
  });
}

/** All three profiles with defaults; the row is created on first read. */
export async function readAssistantsFile(): Promise<AssistantsFile> {
  const [row, platformModel] = await Promise.all([db.setting.findUnique({ where: { key: ASSISTANTS_SETTING_KEY }, select: { value: true } }), platformModelRef()]);
  const file = parseAssistants(row?.value, platformModel);
  if (!row) {
    await db.setting
      .create({ data: { key: ASSISTANTS_SETTING_KEY, value: JSON.stringify(file), group: "ai", label: "AI assistants (managed on the Assistants page)" } })
      .catch(() => undefined); // another request created it first
  }
  return file;
}

export async function readAssistantProfile(key: AssistantKey): Promise<AssistantProfile> {
  return toProfile((await readAssistantsFile()).assistants[key]);
}

export async function readAssistantProfiles(): Promise<Record<AssistantKey, AssistantProfile>> {
  const file = await readAssistantsFile();
  return Object.fromEntries(ASSISTANT_KEYS.map((key) => [key, toProfile(file.assistants[key])])) as Record<AssistantKey, AssistantProfile>;
}

/** Audit values of the changed fields (long texts as lengths, lists as added / removed). */
function auditChanges(before: AssistantProfile, after: AssistantProfile, fields: string[]): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  for (const field of fields) {
    if (field === "instructions") changes.instructions = { beforeChars: before.instructions.length, afterChars: after.instructions.length };
    else if (field === "tools") changes.tools = { on: after.tools.filter((t) => !before.tools.includes(t)), off: before.tools.filter((t) => !after.tools.includes(t)) };
    else if (field === "models") changes.models = after.models.map((m) => ({ ref: m.ref, label: m.label, creditSenPer1k: m.creditSenPer1k, ...(m.tier ? { tier: m.tier } : {}) }));
    else changes[field] = { before: before[field as keyof AssistantProfile], after: after[field as keyof AssistantProfile] };
  }
  return changes;
}

/**
 * Validate and save one profile edit. Newly allowed models must be offered by a provider with a
 * saved key (models already allowed may stay while their provider is down). Unchanged edits are not
 * written or audited.
 */
export async function saveAssistantProfile(key: AssistantKey, patch: unknown, actor: ServiceActor): Promise<{ profile: AssistantProfile; changed: string[] }> {
  const file = await readAssistantsFile();
  const current = toProfile(file.assistants[key]);
  const { profile, errors, changed } = validateProfilePatch(current, patch);
  if (changed.includes("models")) {
    const offered = new Set((await listModelChoices(ASSISTANT_ACTOR_ROLE[key])).map((choice) => choice.ref));
    profile.models.forEach((model, index) => {
      const isNew = !current.models.some((existing) => existing.ref === model.ref);
      if (isNew && !offered.has(model.ref)) errors.push({ field: `models.${index}.ref`, message: `${model.ref} is not offered by a provider with a saved key (Settings → AI provider)` });
    });
  }
  if (errors.length > 0) throw new AssistantProfileError(errors);
  if (changed.length === 0) return { profile: current, changed };

  const saved: AssistantProfile = { ...profile, updatedAt: new Date().toISOString(), updatedBy: actor.name };
  await writeFile({ ...file, assistants: { ...file.assistants, [key]: { ...saved, knownTools: reachableToolNames(key) } } });
  await auditLog({
    source: actor.via ?? "admin",
    action: "assistant_update",
    message: `${saved.name} settings updated: ${changed.join(", ")}`,
    meta: { assistant: key, fields: changed, changes: auditChanges(current, saved, changed), by: actor.name, adminId: actor.id },
  });
  return { profile: saved, changed };
}

/** GET /api/admin/assistants: profiles, their tools with the matrix decision, every allowable model, 30-day usage, tokens per question and the credit-exempt roles. */
export async function readAdminAssistants(): Promise<AdminAssistantsResponse> {
  const [profiles, models, matrixRow, exemptRoles] = await Promise.all([
    readAssistantProfiles(),
    listModelChoices(),
    db.setting.findUnique({ where: { key: MATRIX_SETTING_KEY }, select: { value: true } }),
    readCreditExemptRoles(),
  ]);
  const matrix = parseMatrix(matrixRow?.value);
  const offered = new Set(models.map((model) => model.ref));
  const assistants = await Promise.all(
    ASSISTANT_KEYS.map(async (key): Promise<AdminAssistantView> => {
      const profile = profiles[key];
      const actorRole = ASSISTANT_ACTOR_ROLE[key];
      return {
        profile,
        actorRole,
        tools: toolsForRole(actorRole).map((tool) => ({
          name: tool.name,
          title: tool.title,
          catalogId: tool.catalogId,
          decision: matrix[tool.catalogId] ?? DEFAULT_MATRIX[tool.catalogId] ?? "FORBIDDEN",
          enabled: profile.tools.includes(tool.name),
          defaultOn: isToolOnByDefault(key, tool.name),
        })),
        unavailableModels: profile.models.map((model) => model.ref).filter((ref) => !offered.has(ref)),
        usage30d: await assistantUsage30d(key),
        typicalTokens: await typicalReplyTokens(key),
      };
    }),
  );
  return { assistants, models, exemptRoles };
}
