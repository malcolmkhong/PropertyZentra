import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, Building2, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatPsfShort, labelize, TENURE_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ProjectCardData = {
  id: string;
  slug: string;
  name: string;
  developer: string;
  type: string;
  tenure: string;
  areaName: string | null;
  image: string | null;
  completionYear: number | null;
  medianPsf: number | null;
  floors: number | null;
  verified: boolean;
};

export function ProjectCard({ project, className }: { project: ProjectCardData; className?: string }) {
  return (
    <Link
      href={`/projects/${project.slug}`}
      className={cn(
        "group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md",
        className
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {project.image ? (
          <Image
            src={project.image}
            alt={project.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">No image</div>
        )}
        <Badge className="absolute left-2.5 top-2.5 bg-bronze text-white hover:bg-bronze">{labelize(project.type)}</Badge>
        {project.verified && (
          <span
            className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur"
            aria-label="Verified project"
          >
            <BadgeCheck className="h-4 w-4 text-bronze" aria-hidden />
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-1 font-serif text-base font-semibold tracking-tight group-hover:text-bronze-dark">
          {project.name}
        </h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="h-3 w-3" aria-hidden />
          <span className="line-clamp-1">
            {project.areaName ?? "—"}
            {project.tenure ? ` · ${TENURE_LABELS[project.tenure] ?? labelize(project.tenure)}` : ""}
          </span>
        </p>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Building2 className="h-3 w-3 shrink-0" aria-hidden />
          <span className="line-clamp-1">{project.developer}</span>
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
          <span className="font-medium text-foreground">{formatPsfShort(project.medianPsf)}</span>
          <span className="flex items-center gap-1.5 text-muted-foreground">
            {project.completionYear != null && <span>Completed {project.completionYear}</span>}
            {project.floors != null && (
              <Badge variant="secondary" className="font-normal">
                {project.floors} floors
              </Badge>
            )}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function ProjectCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
      <div className="aspect-[16/10] animate-pulse bg-muted" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
        <div className="h-3 w-2/5 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}
