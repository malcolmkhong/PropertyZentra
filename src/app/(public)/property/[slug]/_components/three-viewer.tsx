"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

const Building3D = dynamic(() => import("@/components/three/building-3d"), {
  ssr: false,
  loading: () => <div className="h-[420px] w-full animate-pulse rounded-lg bg-muted" />,
});
const House3D = dynamic(() => import("@/components/three/house-3d"), {
  ssr: false,
  loading: () => <div className="h-[380px] w-full animate-pulse rounded-lg bg-muted" />,
});

export type ThreeVariant = "building" | "house" | "none";

/**
 * 3D visualisation island (client-only via ssr:false):
 * - high-rise with a project of >5 floors -> Building3D with floor selection
 * - landed types -> House3D
 * The server page decides the variant and omits the section entirely for "none".
 */
export function ThreeViewer({
  variant,
  floors,
  projectName,
  bedrooms,
  title,
}: {
  variant: ThreeVariant;
  floors?: number | null;
  projectName?: string | null;
  bedrooms?: number | null;
  title: string;
}) {
  const [selectedFloor, setSelectedFloor] = useState<number | null>(null);

  if (variant === "none") return null;

  return (
    <div className="space-y-3">
      {variant === "building" ? (
        <Building3D
          floors={floors ?? 30}
          name={projectName ?? "Building"}
          unitsPerFloor={6}
          height={420}
          onFloorSelect={setSelectedFloor}
        />
      ) : (
        <House3D name={projectName ?? title} bedrooms={bedrooms ?? 4} height={380} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Illustrative model — for orientation only.</span>
        {variant === "building" && (
          <span aria-live="polite">
            {selectedFloor
              ? `Floor ${selectedFloor} of ${floors ?? "?"} selected`
              : `${floors ?? "?"} floors — click a floor to inspect`}
          </span>
        )}
      </div>
    </div>
  );
}
