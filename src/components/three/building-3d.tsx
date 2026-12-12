"use client";

import { useMemo, useState, Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";

export type Building3DProps = {
  floors?: number;
  name?: string;
  unitsPerFloor?: number;
  autoRotate?: boolean;
  className?: string;
  height?: number;
  onFloorSelect?: (floor: number | null) => void;
};

const CHARCOAL = "#3c454d";
const BRONZE = "#A88B63";
const GLASS = "#b9c2c8";
/** Height of one storey in scene units (tower, crown and camera all use it). */
const FLOOR_HEIGHT = 0.62;

function Tower({ floors, selected, onSelect }: { floors: number; selected: number | null; onSelect: (floor: number | null) => void }) {
  const floorHeight = FLOOR_HEIGHT;
  const slabHeight = 0.1;
  const width = 4.2;
  const depth = 3.2;
  const floorMeshes = useMemo(() => {
    const meshes: React.ReactElement[] = [];
    for (let floorIndex = 0; floorIndex < floors; floorIndex++) {
      const centerY = floorIndex * floorHeight + floorHeight / 2;
      const isSelected = selected === floorIndex + 1;
      const glassColor = isSelected ? BRONZE : GLASS;
      meshes.push(
        <group key={floorIndex} position={[0, centerY, 0]}>
          {/* glass curtain wall */}
          <mesh
            onPointerDown={(event) => { event.stopPropagation(); onSelect(isSelected ? null : floorIndex + 1); }}
            castShadow
          >
            <boxGeometry args={[width, floorHeight - slabHeight, depth]} />
            <meshStandardMaterial
              color={glassColor}
              transparent
              opacity={isSelected ? 0.95 : 0.55}
              metalness={0.35}
              roughness={0.25}
            />
          </mesh>
          {/* slab */}
          <mesh position={[0, -(floorHeight - slabHeight) / 2, 0]} receiveShadow>
            <boxGeometry args={[width + 0.18, slabHeight, depth + 0.18]} />
            <meshStandardMaterial color={isSelected ? BRONZE : "#e8eaeb"} roughness={0.7} />
          </mesh>
        </group>
      );
    }
    return meshes;
  }, [floors, selected, onSelect]);

  return <group>{floorMeshes}</group>;
}

function Core() {
  return (
    <mesh position={[0, 0, 0]}>
      <boxGeometry args={[1.4, 999, 1.4]} />
      <meshStandardMaterial color={CHARCOAL} roughness={0.8} />
    </mesh>
  );
}

function Context() {
  // surrounding low-rise urban blocks (illustrative)
  const blocks = useMemo(() => {
    const blockList: { pos: [number, number, number]; size: [number, number, number] }[] = [];
    const seeds = [
      [-9, 6.5, -4, 3, 5, 3], [-7, 4.8, 6, 2.6, 3.5, 3], [8, 5.6, -5, 3.2, 4.2, 3.4],
      [9, 4.4, 4, 2.8, 3.2, 2.8], [-6, 3.8, -8, 2.4, 2.8, 2.6], [6, 3.4, 8, 2.5, 2.6, 2.5],
      [-11, 4.0, 3, 2.2, 3, 2.4], [11, 3.6, -2, 2, 2.8, 2.4],
    ];
    for (const [x, , z, blockWidth, blockHeight, blockDepth] of seeds) {
      blockList.push({ pos: [x, blockHeight / 2, z], size: [blockWidth, blockHeight, blockDepth] });
    }
    return blockList;
  }, []);
  return (
    <group>
      {blocks.map((block, index) => (
        <mesh key={index} position={block.pos} castShadow receiveShadow>
          <boxGeometry args={block.size} />
          <meshStandardMaterial color="#d3d7d9" roughness={0.85} />
        </mesh>
      ))}
      {/* roads strip */}
      <mesh position={[0, 0.02, -11]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[40, 2.4]} />
        <meshStandardMaterial color="#c4c8ca" roughness={0.9} />
      </mesh>
    </group>
  );
}

function Ground() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#eef0f0" roughness={1} />
      </mesh>
      {/* podium */}
      <mesh position={[0, 0.35, 0]} receiveShadow castShadow>
        <boxGeometry args={[7.2, 0.7, 6.2]} />
        <meshStandardMaterial color="#e2e4e5" roughness={0.8} />
      </mesh>
      {/* lobby entrance */}
      <mesh position={[0, 1.25, 3.1]}>
        <boxGeometry args={[2.4, 1.6, 0.2]} />
        <meshStandardMaterial color={CHARCOAL} roughness={0.5} />
      </mesh>
    </group>
  );
}

function Crown({ floors }: { floors: number }) {
  const top = floors * FLOOR_HEIGHT + 1.4;
  return (
    <group position={[0, top, 0]}>
      <mesh castShadow>
        <boxGeometry args={[3, 0.9, 2.2]} />
        <meshStandardMaterial color={BRONZE} roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.8, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 0.8, 8]} />
        <meshStandardMaterial color={CHARCOAL} />
      </mesh>
    </group>
  );
}

export default function Building3D({
  floors = 30,
  name = "Building",
  unitsPerFloor = 6,
  autoRotate = true,
  className,
  height = 420,
  onFloorSelect,
}: Building3DProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const [rotate, setRotate] = useState(autoRotate);
  const towerTop = floors * FLOOR_HEIGHT;

  const handleSelect = (floor: number | null) => {
    setSelected(floor);
    onFloorSelect?.(floor);
  };

  return (
    <div className={className}>
      <div className="relative overflow-hidden rounded-lg border bg-[#f6f7f7]" style={{ height }}>
        <Canvas shadows dpr={[1, 1.75]} camera={{ position: [16, towerTop * 0.85 + 6, 18], fov: 42 }}>
          <color attach="background" args={["#f6f7f7"]} />
          <fog attach="fog" args={["#f6f7f7", 55, 110]} />
          <ambientLight intensity={0.75} />
          <directionalLight position={[22, 34, 16]} intensity={1.35} castShadow shadow-mapSize={[1024, 1024]} />
          <directionalLight position={[-18, 20, -14]} intensity={0.35} />
          <Suspense fallback={null}>
            <Ground />
            <Core />
            <Tower floors={floors} selected={selected} onSelect={handleSelect} />
            <Crown floors={floors} />
            <Context />
            <OrbitControls
              makeDefault
              autoRotate={rotate}
              autoRotateSpeed={0.9}
              enablePan
              minDistance={10}
              maxDistance={60}
              maxPolarAngle={Math.PI / 2.05}
              target={[0, towerTop * 0.55, 0]}
            />
          </Suspense>
        </Canvas>

        {/* overlay UI */}
        <div className="pointer-events-none absolute left-3 top-3 rounded-md bg-charcoal/85 px-3 py-1.5 text-white backdrop-blur">
          <p className="font-serif text-sm font-semibold">{name}</p>
          <p className="text-[10px] uppercase tracking-wider text-white/60">Illustrative 3D model · {floors} floors</p>
        </div>
        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
          <div className="rounded-md border bg-card/95 px-3 py-1.5 text-xs shadow-sm backdrop-blur">
            {selected ? (
              <span>
                <span className="font-semibold text-bronze-dark">Floor {selected}</span>
                <span className="text-muted-foreground"> · {unitsPerFloor} units · click again to clear</span>
              </span>
            ) : (
              <span className="text-muted-foreground">Click a floor to select · drag to rotate · scroll to zoom</span>
            )}
          </div>
          <button
            onClick={() => setRotate((isRotating) => !isRotating)}
            className="rounded-md border bg-card/95 px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur transition-colors hover:bg-muted"
            aria-pressed={rotate}
          >
            {rotate ? "Pause rotation" : "Resume rotation"}
          </button>
        </div>
      </div>
    </div>
  );
}
