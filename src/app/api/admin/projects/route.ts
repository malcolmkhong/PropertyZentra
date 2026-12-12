import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";

import { errorMessage } from "@/lib/core/api-client";
import { readPagination } from "@/lib/core/pagination";
import { serviceErrorBody } from "@/lib/services/service-utils";
import { PROJECT_INCLUDE, createProject } from "@/lib/services/projects";

/** GET /api/admin/projects?q=&status=&type=&page=&pageSize= */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") ?? "").trim();
    const status = (sp.get("status") ?? "").trim();
    const type = (sp.get("type") ?? "").trim();
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 20, maxPageSize: 100 });

    const where: Prisma.ProjectWhereInput = {};
    if (q) where.OR = [{ name: { contains: q } }, { developer: { contains: q } }];
    if (status) where.status = status;
    if (type) where.type = type;

    const [items, total] = await Promise.all([
      db.project.findMany({
        where,
        orderBy: { name: "asc" },
        skip,
        take: pageSize,
        include: PROJECT_INCLUDE,
      }),
      db.project.count({ where }),
    ]);
    return NextResponse.json({ items, total, page, pageSize });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to load projects") },
      { status: 500 }
    );
  }
}

/** POST /api/admin/projects — create a project (rules in src/lib/services/projects.ts). */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    const created = await createProject(body, { id: user.id, name: user.name });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    return NextResponse.json({ error: errorMessage(err, "Failed to create project") }, { status: 500 });
  }
}