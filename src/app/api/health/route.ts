/**
 * [INPUT]: depends on db from @/lib/core/db and commit/environment system variables (VERCEL_GIT_COMMIT_SHA, GIT_COMMIT_SHA, VERCEL_DEPLOYMENT_ID, VERCEL_ENV, NODE_ENV)
 * [OUTPUT]: GET /api/health returns release identity, deployment ID and dependency checks (database, AI config, storage, scheduler)
 * [POS]: public deployment verification endpoint used by scripts/verify-production.ts after deployment
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { getDependencyHealth } from "@/lib/core/pipeline-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const commitSha = (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT_SHA ?? "").trim() || null;
  const deploymentId = (process.env.VERCEL_DEPLOYMENT_ID ?? "").trim() || null;
  const environment = process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "unknown";

  const dependencies = await getDependencyHealth();
  const checks = {
    database: dependencies.database,
    ai: dependencies.ai,
    storage: dependencies.storage,
    scheduler: dependencies.scheduler,
  };
  const ok = dependencies.database === "ok";
  if (!ok) console.error("GET /api/health database check failed");
  return NextResponse.json(
    {
      ok,
      service: "propertyzentra",
      commitSha,
      deploymentId,
      environment,
      checks,
      timestamp: new Date().toISOString(),
    },
    { status: ok ? 200 : 503 },
  );
}
