import { MARKER_KIND_STYLE, type MarkerKind } from "./marker-kinds";

/** Row of colour-dot chips explaining the marker kinds shown on a map (server component). */
export function MapLegend({ items }: { items: { kind: MarkerKind; label: string }[] }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {items.map((item) => (
        <span
          key={item.kind}
          className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs text-muted-foreground"
        >
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: MARKER_KIND_STYLE[item.kind].color }} aria-hidden />
          {item.label}
        </span>
      ))}
    </div>
  );
}
