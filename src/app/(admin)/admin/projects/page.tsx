import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { ProjectsManager } from "./_components/projects-manager";
import type { ProjectListItem } from "./_components/projects-manager";
import { PAGE_SIZE } from "./_components/projects-manager/projects-types";

export const metadata: Metadata = {
  title: "Projects",
  description: "Manage residential projects and buildings, their details and verification.",
};

export default async function AdminProjectsPage() {
  const [rows, total, areas] = await Promise.all([
    db.project.findMany({
      orderBy: { name: "asc" },
      take: PAGE_SIZE,
      include: { area: { select: { name: true } } },
    }),
    db.project.count(),
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, state: true } }),
  ]);

  const items: ProjectListItem[] = rows.map((project) => ({
    id: project.id,
    slug: project.slug,
    name: project.name,
    developer: project.developer,
    type: project.type,
    tenure: project.tenure,
    address: project.address,
    areaId: project.areaId,
    areaName: project.area?.name ?? null,
    completionYear: project.completionYear,
    totalUnits: project.totalUnits,
    blocks: project.blocks,
    floors: project.floors,
    maintenanceFee: project.maintenanceFee,
    description: project.description,
    facilities: project.facilities,
    image: project.image,
    images: project.images,
    latitude: project.latitude,
    longitude: project.longitude,
    medianPsf: project.medianPsf,
    priceFrom: project.priceFrom,
    status: project.status,
    verified: project.verified,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage developments and buildings, their details, verification and status.
        </p>
      </div>
      <ProjectsManager initialItems={items} initialTotal={total} areas={areas} />
    </div>
  );
}
