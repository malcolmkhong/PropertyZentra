import { cn } from "@/lib/core/utils";

/**
 * Consistent titled section wrapper.
 */
export function Section({
  title,
  description,
  action,
  children,
  className,
  contentClassName,
  id,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("mx-auto w-full max-w-7xl px-4 py-10 lg:px-8", className)}>
      {(title || action) && (
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {title && <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>}
            {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={contentClassName}>{children}</div>
    </section>
  );
}
