/**
 * [INPUT]: depends on cached project directory and area list queries
 * [OUTPUT]: projects directory page with filters
 * [POS]: public project directory; reads the tagged projects/areas cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { searchParamValue, type PageSearchParams } from "@/components/public/search-params";
import { ProjectCard } from "./_components/project-card";
import { ProjectFilters } from "./_components/project-filters";

export const metadata: Metadata = {
  title: "Projects & Buildings — residential building directory",
  description:
    "Browse existing residential buildings across Kuala Lumpur and Selangor — condominiums, serviced residences, apartments and townhouses with median psf, tenure, completion year and active listings.",
  alternates: { canonical: "/projects" },
};

const PROJECT_TYPES = ["CONDOMINIUM", "SERVICED_RESIDENCE", "APARTMENT", "TOWNHOUSE"] as const;

const getProjectDirectory = cachedPublicQuery(
  async () => {
    const [projects, areas] = await Promise.all([
      db.project.findMany({
        where: { status: "ACTIVE" },
        include: { area: { select: { name: true, slug: true } } },
        orderBy: { name: "asc" },
      }),
      db.area.findMany({ select: { name: true, slug: true }, orderBy: { name: "asc" } }),
    ]);
    return { projects, areas };
  },
  ["public-project-directory"],
  { revalidate: 120, tags: [PUBLIC_CACHE_TAGS.projects, PUBLIC_CACHE_TAGS.areas] },
);

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const params = await searchParams;
  const query = searchParamValue(params, "q").trim();
  const type = searchParamValue(params, "type").trim().toUpperCase();
  const areaSlug = searchParamValue(params, "area").trim();

  const { projects, areas } = await getProjectDirectory();

  const searchText = query.toLowerCase();
  const filtered = projects.filter((project) => {
    if (type && project.type !== type) return false;
    if (areaSlug && project.area?.slug !== areaSlug) return false;
    if (searchText) {
      const searchableText = [project.name, project.developer, project.area?.name ?? "", project.address ?? ""].join(" ").toLowerCase();
      if (!searchableText.includes(searchText)) return false;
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
          {query && (
            <>
              {" "}
              matching &ldquo;<span className="font-medium text-foreground">{query}</span>&rdquo;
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
            {filtered.map((project) => (
              <ProjectCard key={project.id} project={{ ...project, areaName: project.area?.name ?? null }} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
