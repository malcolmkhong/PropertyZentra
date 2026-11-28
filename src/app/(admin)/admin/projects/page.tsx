import type { Metadata } from "next";
import { db } from "@/lib/db";
import { ProjectsManager } from "./_components/projects-manager";
import type { AreaOption, ProjectListItem } from "./_components/projects-manager";

export const metadata: Metadata = {
  title: "Projects",
  description: "Manage residential projects and buildings, their details and verification.",
};

export default async function AdminProjectsPage() {
  const pageSize = 20;

  const [rows, total, areas] = await Promise.all([
    db.project.findMany({
      orderBy: { name: "asc" },
      take: pageSize,
      include: { area: { select: { name: true, slug: true } } },
    }),
    db.project.count(),
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, state: true } }),
  ]);

  const items: ProjectListItem[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    developer: r.developer,
    type: r.type,
    tenure: r.tenure,
    address: r.address,
    areaId: r.areaId,
    areaName: r.area?.name ?? null,
    completionYear: r.completionYear,
    totalUnits: r.totalUnits,
    blocks: r.blocks,
    floors: r.floors,
    maintenanceFee: r.maintenanceFee,
    description: r.description,
    facilities: r.facilities,
    image: r.image,
    images: r.images,
    latitude: r.latitude,
    longitude: r.longitude,
    medianPsf: r.medianPsf,
    priceFrom: r.priceFrom,
    status: r.status,
    verified: r.verified,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage developments and buildings, their details, verification and status.
        </p>
      </div>
      <ProjectsManager initialItems={items} initialTotal={total} areas={areas as AreaOption[]} />
    </div>
  );
}
