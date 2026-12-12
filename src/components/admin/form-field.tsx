/** Admin form building blocks: labelled field, section heading and error banner for create / edit dialogs. */
import { Label } from "@/components/ui/label";

/** One labelled form control with an optional required marker and hint line. */
export function FormField({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
      {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Small uppercase heading that groups related fields inside a form dialog. */
export function FormSectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-wider text-bronze-dark">{children}</p>;
}

/** Validation / save error shown above a form; renders nothing without a message. */
export function FormErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {message}
    </div>
  );
}
