import { Breadcrumbs, type Crumb } from "./breadcrumbs";
import { cn } from "@/lib/core/utils";

/**
 * Consistent page header band used across all public pages.
 */
export function PageHeader({
  title,
  description,
  crumbs,
  actions,
  className,
}: {
  title: string;
  description?: string;
  crumbs?: Crumb[];
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("border-b bg-card", className)}>
      <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8 lg:py-10">
        {crumbs && crumbs.length > 0 && <Breadcrumbs items={crumbs} className="mb-4" />}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{title}</h1>
            {description && <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      </div>
    </div>
  );
}
