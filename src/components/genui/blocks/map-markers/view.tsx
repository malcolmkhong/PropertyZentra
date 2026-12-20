"use client";

/**
 * map-markers view: the site's TomTom map (src/components/map/map-view, loaded only in the
 * browser) with one pin per listing / area, fitted to the pins. The map mounts only once the block
 * is scrolled into view (the map engine is heavy). Narrow: 180 px map with the places listed below;
 * regular: 240 px; wide / Expand: 300 / 420 px with the list beside the map.
 */
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { MapPin } from "lucide-react";
import type { MapMarker } from "@/components/map/map-view";
import { Skeleton as SkeletonBox } from "@/components/ui/skeleton";
import { fillText } from "@/lib/chat/chat-i18n";
import type { BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { MAP_MARKERS_TEXT, type MapMarkersProps } from "./spec";

const MapView = dynamic(() => import("@/components/map/map-view"), {
  ssr: false,
  loading: () => <SkeletonBox className="h-full w-full rounded-none" />,
});

const MAP_HEIGHT = "h-[180px] @[420px]:h-[240px] @[600px]:h-[300px]";

/** MapView writes labels into its pin popups as HTML: the block's text goes in as plain text. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** True once the element has been on screen (then stays mounted). */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (seen || !element) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setSeen(true); }, { rootMargin: "120px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen]);
  return { ref, seen };
}

export function View({ props, lang, expanded }: BlockViewProps<MapMarkersProps>) {
  const text = MAP_MARKERS_TEXT[lang];
  const { ref, seen } = useSeen<HTMLDivElement>();
  const markers: MapMarker[] = props.markers.map((item) => ({
    lat: item.lat,
    lng: item.lng,
    label: escapeHtml(item.label),
    ...(item.kind === "property" && item.detail ? { price: escapeHtml(item.detail) } : {}),
    ...(item.href ? { href: item.href } : {}),
    kind: item.kind,
  }));

  return (
    <section aria-label={props.title ?? fillText(text.places, { n: props.markers.length })} className="@container flex w-full min-w-0 flex-col gap-2">
      <p className="pr-9 text-xs text-muted-foreground max-sm:pr-12">
        {props.title ? `${props.title} · ` : ""}{fillText(text.places, { n: props.markers.length })}
        {props.unplaced ? ` · ${fillText(text.unplaced, { n: props.unplaced })}` : ""}
      </p>
      <div className={cn("flex flex-col gap-2", expanded && "@[600px]:flex-row")}>
        {/* flex-1 only beside the list (row): in the column layout a 0 flex-basis would win over the height */}
        <div ref={ref} className={cn("w-full min-w-0 overflow-hidden rounded-lg border bg-muted", expanded ? "h-[420px] @[600px]:flex-1" : MAP_HEIGHT)}>
          {/* compact: folded attribution, no scale bar, overlapping price pins shrink to dots */}
          {seen && <MapView markers={markers} zoom={13} height="100%" fitMarkers compact />}
        </div>
        <ul className={cn("flex flex-col text-xs @[420px]:hidden", expanded && "@[420px]:flex @[600px]:max-h-[420px] @[600px]:w-56 @[600px]:overflow-y-auto")}>
          {props.markers.map((item, index) => (
            <li key={`${item.href ?? item.label}-${index}`} className="border-b last:border-0">
              {item.href ? (
                <Link href={item.href} className="flex min-h-11 items-center gap-2 py-1.5 hover:text-bronze-dark sm:min-h-8">
                  <MapPin className="size-3.5 shrink-0 text-bronze" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.detail && <span className="shrink-0 text-muted-foreground">{item.detail}</span>}
                </Link>
              ) : (
                <span className="flex min-h-8 items-center gap-2 py-1.5">
                  <MapPin className="size-3.5 shrink-0 text-bronze" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** A map-sized placeholder (the pin count is not known before the tool answers). */
export function Skeleton() {
  return (
    <div aria-busy className="@container flex w-full min-w-0 flex-col gap-2">
      <div className="h-3 w-32 animate-pulse rounded bg-muted" />
      <div className={cn("w-full animate-pulse rounded-lg bg-muted", MAP_HEIGHT)} />
    </div>
  );
}
