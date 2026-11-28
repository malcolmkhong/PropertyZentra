import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ProjectCard } from "./_components/project-card";
import { ProjectFilters } from "./_components/project-filters";

export const metadata: Metadata = {
  title: "Projects & Buildings — residential building directory",
  description:
    "Browse existing residential buildings across Kuala Lumpur and Selangor — condominiums, serviced residences, apartments and townhouses with median psf, tenure, completion year and active listings.",
  alternates: { canonical: "/projects" },
};

const PROJECT_TYPES = ["CONDOMINIUM", "SERVICED_RESIDENCE", "APARTMENT", "TOWNHOUSE"] as const;

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(sp: SearchParams, key: string): string {
  const v = sp[key];
  return typeof v === "string" ? v.trim() : "";
}

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = firstParam(sp, "q");
  const type = firstParam(sp, "type").toUpperCase();
  const areaSlug = firstParam(sp, "area");

  const [projects, areas] = await Promise.all([
    db.project.findMany({
      where: { status: "ACTIVE" },
      include: { area: { select: { name: true, slug: true } } },
      orderBy: { name: "asc" },
    }),
    db.area.findMany({ select: { name: true, slug: true }, orderBy: { name: "asc" } }),
  ]);

  const needle = q.toLowerCase();
  const filtered = projects.filter((p) => {
    if (type && p.type !== type) return false;
    if (areaSlug && p.area?.slug !== areaSlug) return false;
    if (needle) {
      const hay = [p.name, p.developer, p.area?.name ?? "", p.address ?? ""].join(" ").toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  return (
    <>
      <PageHeader
        title="Projects & Buildings"
        description="Existing residential buildings — condominiums, serviced residences, apartments and townhouses. Compare median psf, tenure and facilities before diving into the subsale listings inside each one."
        crumbs={[{ label: "Projects" }]}
      />

      <div className="mx-auto w-full max-w-7xl px-4 py-8 lg:px-8">
        <ProjectFilters areas={areas} types={[...PROJECT_TYPES]} />

        <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">
          Showing <span className="font-medium text-foreground">{filtered.length}</span> of{" "}
          {projects.length.toLocaleString("en-MY")} residential buildings
          {q && (
            <>
              {" "}
              matching &ldquo;<span className="font-medium text-foreground">{q}</span>&rdquo;
            </>
          )}
          .
        </p>

        {filtered.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={Building2}
              title="No buildings match your filters"
              description="Try a different search term, building type or area — or clear the filters to see the full directory."
              action={
                <Button asChild variant="outline">
                  <Link href="/projects">Clear filters</Link>
                </Button>
              }
            />
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p) => (
              <ProjectCard
                key={p.id}
                project={{
                  id: p.id,
                  slug: p.slug,
                  name: p.name,
                  developer: p.developer,
                  type: p.type,
                  tenure: p.tenure,
                  areaName: p.area?.name ?? null,
                  image: p.image,
                  completionYear: p.completionYear,
                  medianPsf: p.medianPsf,
                  floors: p.floors,
                  verified: p.verified,
                }}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
