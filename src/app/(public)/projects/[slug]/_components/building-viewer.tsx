"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

const Building3D = dynamic(() => import("@/components/three/building-3d"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-lg" />,
});

/**
 * Client island for the illustrative 3D building model.
 */
export function BuildingViewer({
  floors,
  name,
  unitsPerFloor,
  height = 420,
}: {
  floors: number;
  name: string;
  unitsPerFloor: number;
  height?: number;
}) {
  return (
    <Building3D
      floors={floors}
      name={name}
      unitsPerFloor={unitsPerFloor}
      height={height}
      autoRotate
    />
  );
}
