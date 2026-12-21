/**
 * [INPUT]: depends on admin session, AiDatasetSnapshot registry, AiDataConsent MODEL_TRAINING rows and aggregate-only User counts
 * [OUTPUT]: GET lists snapshots; POST creates a draft; PATCH approves; export returns suppressed aggregate cohorts for training-consented accounts
 * [POS]: governed evaluation dataset boundary; MODEL_TRAINING consent gates cohort membership and no person-level rows leave the API
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";

export const dynamic = "force-dynamic";

const MIN_COHORT = 20;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function view(row: any) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    sourceCriteria: row.sourceCriteria,
    consentBasis: row.consentBasis,
    status: row.status,
    filePath: row.filePath ?? null,
    createdBy: row.createdBy,
    approvedBy: row.approvedBy ?? null,
    createdAt: row.createdAt.toISOString(),
    exportedAt: row.exportedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const rows = await db.aiDatasetSnapshot.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return NextResponse.json({ datasets: rows.map(view) });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as {
    name?: unknown;
    description?: unknown;
    sourceCriteria?: unknown;
    consentBasis?: unknown;
    expiresAt?: unknown;
  };
  const name = text(body.name);
  const sourceCriteria = text(body.sourceCriteria);
  const consentBasis = text(body.consentBasis);
  if (!name || !sourceCriteria || !consentBasis) {
    return NextResponse.json({ error: "name, sourceCriteria and consentBasis are required" }, { status: 400 });
  }
  const expiresAt = text(body.expiresAt) ? new Date(text(body.expiresAt)) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) {
    return NextResponse.json({ error: "expiresAt is invalid" }, { status: 400 });
  }
  const row = await db.aiDatasetSnapshot.create({
    data: {
      name,
      description: text(body.description) || null,
      sourceCriteria,
      consentBasis,
      createdBy: user.id,
      expiresAt,
    },
  });
  return NextResponse.json({ dataset: view(row) });
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown; expiresAt?: unknown };
  const id = text(body.id);
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  if (body.action === "approve") {
    const row = await db.aiDatasetSnapshot.findUnique({ where: { id }, select: { deletedAt: true } });
    if (!row || row.deletedAt) return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
    const updated = await db.aiDatasetSnapshot.update({
      where: { id },
      data: { status: "APPROVED", approvedBy: user.id },
    });
    return NextResponse.json({ dataset: view(updated) });
  }

  if (body.action === "delete") {
    const updated = await db.aiDatasetSnapshot.update({
      where: { id },
      data: { status: "DELETED", deletedAt: new Date() },
    });
    return NextResponse.json({ dataset: view(updated) });
  }

  if (body.action === "export") {
    const dataset = await db.aiDatasetSnapshot.findUnique({ where: { id } });
    if (!dataset || dataset.deletedAt) return NextResponse.json({ error: "Dataset not found" }, { status: 404 });
    if (dataset.status !== "APPROVED" || !dataset.approvedBy) {
      return NextResponse.json({ error: "Owner approval is required before export" }, { status: 403 });
    }
    if (dataset.expiresAt && dataset.expiresAt.getTime() <= Date.now()) {
      return NextResponse.json({ error: "Dataset snapshot has expired" }, { status: 403 });
    }

    // MODEL_TRAINING consent is the cohort gate: accounts without active consent never enter an export.
    const trainingConsents = await db.aiDataConsent.findMany({
      where: { consentType: "MODEL_TRAINING", status: "ACTIVE" },
      select: { userId: true },
    });
    const eligibleIds = trainingConsents.map((row) => row.userId);
    const grouped = eligibleIds.length > 0
      ? await db.user.groupBy({
          by: ["role", "status"],
          where: { id: { in: eligibleIds } },
          _count: { _all: true },
        })
      : [];
    const cohorts = grouped.map((row) => ({
      role: row.role,
      status: row.status,
      count: row._count._all,
      suppressed: row._count._all < MIN_COHORT,
    }));
    const exported = {
      schema: "propertyzentra.dataset-export.v1",
      datasetId: id,
      minimumCohort: MIN_COHORT,
      consentGate: "MODEL_TRAINING",
      cohorts,
    };
    await db.aiDatasetSnapshot.update({ where: { id }, data: { exportedAt: new Date() } });
    return NextResponse.json({
      export: {
        ...exported,
        cohorts: exported.cohorts.filter((cohort) => !cohort.suppressed),
        suppressedCohorts: exported.cohorts.filter((cohort) => cohort.suppressed).length,
      },
    });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
