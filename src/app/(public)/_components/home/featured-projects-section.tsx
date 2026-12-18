/**
 * [INPUT]: depends on cached public project query and project card helpers
 * [OUTPUT]: FeaturedProjectsSection and its fallback
 * [POS]: homepage project section; reads the tagged projects cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** Homepage "Featured projects" section (server), its project card and Suspense fallback. */
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Box, Building2, MapPin } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { formatPsfShort, parseList } from "@/lib/core/format";
import type { ProjectWithArea } from "./home-types";

const getFeaturedProjects = cachedPublicQuery(
  () =>
    db.project.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ verified: "desc" }, { name: "asc" }],
      take: 4,
      include: { area: { select: { name: true, slug: true } } },
    }),
  ["public-home-projects"],
  { revalidate: 120, tags: [PUBLIC_CACHE_TAGS.projects] },
);

export async function FeaturedProjectsSection() {
  const projects = await getFeaturedProjects();

  return (
    <Section
      title="Featured projects"
      description="Resale-ready developments with verified data and interactive 3D building views."
      action={
        <Button asChild variant="outline" size="sm">
          <Link href="/projects">
            All projects
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      }
      contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      {projects.length > 0 ? (
        projects.map((p) => <ProjectCard key={p.id} project={p} />)
      ) : (
        <EmptyState
          className="sm:col-span-2 lg:col-span-4"
          icon={Building2}
          title="No projects available yet"
          description="Featured developments will appear here once they are published."
          action={
            <Button asChild size="sm">
              <Link href="/projects">Go to projects</Link>
            </Button>
          }
        />
      )}
    </Section>
  );
}

function ProjectCard({ project }: { project: ProjectWithArea }) {
  const img = project.image || parseList<string>(project.images)[0];
  return (
    <Link
      href={`/projects/${project.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="relative aspect-[16/10] bg-muted">
        {img ? (
          <Image
            src={img}
            alt={project.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
        )}
        <Badge className="absolute left-2.5 top-2.5 border-white/70 bg-charcoal/80 text-white backdrop-blur hover:bg-charcoal/80">
          <Box className="mr-1 h-3 w-3" aria-hidden="true" />
          3D view
        </Badge>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-1 text-sm font-medium transition-colors group-hover:text-bronze-dark">
          {project.name}
        </h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="line-clamp-1">{project.area?.name ?? "Klang Valley"}</span>
        </p>
        <p className="mt-2 line-clamp-1 text-xs text-muted-foreground">{project.developer}</p>
        <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs">
          <span className="text-muted-foreground">
            {project.completionYear ? `Completed ${project.completionYear}` : "Completion year —"}
          </span>
          <span className="shrink-0 font-medium text-foreground">{formatPsfShort(project.medianPsf)}</span>
        </div>
      </div>
    </Link>
  );
}

export function ProjectsFallback() {
  return (
    <Section title="Featured projects" contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <Skeleton className="aspect-[16/10] w-full rounded-none" />
          <div className="space-y-2.5 p-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      ))}
    </Section>
  );
}
