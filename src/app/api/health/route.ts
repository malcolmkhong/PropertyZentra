/**
 * [INPUT]: depends on db from @/lib/core/db and Vercel/GitHub system environment variables
 * [OUTPUT]: GET /api/health returns release identity, deployment ID, and database connectivity
 * [POS]: public deployment verification endpoint used by scripts/verify-production.ts after promotion
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const commitSha = (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT_SHA ?? "").trim() || null;
  const deploymentId = (process.env.VERCEL_DEPLOYMENT_ID ?? "").trim() || null;
  const environment = process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "unknown";

  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({
      ok: true,
      service: "propertyzentra",
      commitSha,
      deploymentId,
      environment,
      checks: { database: "ok" },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/health database check failed", error);
    return NextResponse.json(
      {
        ok: false,
        service: "propertyzentra",
        commitSha,
        deploymentId,
        environment,
        checks: { database: "failed" },
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
