import { db } from "@/lib/core/db";

/**
 * Central audit trail. Important administrative and moderation actions are
 * recorded in the SystemLog table with level AUDIT so admins can review
 * platform activity (see /admin/logs).
 */
export async function auditLog(entry: {
  source: "admin" | "agent" | "auth" | "api" | "scheduler" | "ai_chat";
  action: string;
  message: string;
  meta?: Record<string, unknown>;
  level?: "INFO" | "WARN" | "ERROR" | "AUDIT";
}) {
  try {
    await db.systemLog.create({
      data: {
        level: entry.level ?? "AUDIT",
        source: entry.source,
        action: entry.action,
        message: entry.message,
        meta: entry.meta ? JSON.stringify(entry.meta) : null,
      },
    });
  } catch (e) {
    // audit logging must never break the request that triggered it
    console.error("[audit] failed to write audit log:", e);
  }
}
