/**
 * [INPUT]: depends on Prisma User and verifyUserLicense from license-verification
 * [OUTPUT]: exports BackfillSummary and backfillApprovedAgents
 * [POS]: one-time automatic backfill for approved agents created before LPEPH verification; keeps verification service under file-size limit
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import {
  LICENSE_CATEGORIES,
  verifyUserLicense,
  type LicenseCategory,
  type LicenseProfile,
  type LicenseVerificationStatus,
} from "./license-verification";

export type BackfillSummary = {
  checked: number;
  verified: number;
  rejected: number;
  errors: number;
  skipped: number;
  results: Array<{
    userId: string;
    name: string;
    category: LicenseCategory;
    registrationNumber: string;
    status: LicenseVerificationStatus;
    reason: string | null;
  }>;
};

function normalizeKey(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function inferBackfillCategory(registrationNumber: string): LicenseCategory {
  const raw = registrationNumber.toUpperCase().trim();
  const compact = normalizeKey(raw);
  if (/^E\s*\(\s*\d+\s*\)/.test(raw)) return "FIRM";
  if (/^(PEA|PV|REA|PM|PPM|V|A)/.test(compact)) return "MEMBER";
  if (/^REN/.test(compact) || /^\d+$/.test(compact)) return "NEGOTIATOR";
  return "NEGOTIATOR";
}

function backfillCategoryCandidates(registrationNumber: string, stored: string | null): LicenseCategory[] {
  const inferred = inferBackfillCategory(registrationNumber);
  const primary = stored && (LICENSE_CATEGORIES as readonly string[]).includes(stored) ? (stored as LicenseCategory) : inferred;
  return [primary, ...LICENSE_CATEGORIES.filter((category) => category !== primary)];
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Automatic backfill for approved agents missing active LPEPH verification (retries UNVERIFIED, ERROR and REJECTED). */
export async function backfillApprovedAgents(
  actor: { id: string; name: string; via?: "ai_chat" },
  options: { limit?: number; userIds?: string[] } = {},
): Promise<BackfillSummary> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const agents = await db.user.findMany({
    where: {
      role: "AGENT",
      agentStatus: "APPROVED",
      licenseVerificationStatus: { in: ["UNVERIFIED", "ERROR", "REJECTED"] },
      ...(options.userIds?.length ? { id: { in: options.userIds.slice(0, 100) } } : {}),
    },
    orderBy: { updatedAt: "asc" },
    take: limit,
    select: { id: true, name: true, license: true, licenseVerificationCategory: true },
  });

  const summary: BackfillSummary = { checked: 0, verified: 0, rejected: 0, errors: 0, skipped: 0, results: [] };
  for (const agent of agents) {
    const registrationNumber = typeof agent.license === "string" ? agent.license.trim() : "";
    if (registrationNumber.length < 3) {
      summary.skipped += 1;
      continue;
    }

    const candidates = backfillCategoryCandidates(registrationNumber, agent.licenseVerificationCategory);
    let lastResult: LicenseProfile | null = null;
    let usedCategory = candidates[0];
    for (const category of candidates) {
      usedCategory = category;
      lastResult = await verifyUserLicense({ userId: agent.id, category, registrationNumber, actor });
      const notFound = lastResult.status === "REJECTED" && (lastResult.reason ?? "").includes("not found");
      if (!notFound) break;
      await wait(250);
    }
    if (!lastResult) continue;

    summary.checked += 1;
    if (lastResult.status === "VERIFIED") summary.verified += 1;
    else if (lastResult.status === "REJECTED") summary.rejected += 1;
    else if (lastResult.status === "ERROR") summary.errors += 1;
    summary.results.push({
      userId: agent.id,
      name: agent.name,
      category: usedCategory,
      registrationNumber,
      status: lastResult.status,
      reason: lastResult.reason,
    });
    await wait(250);
  }
  return summary;
}
