"use client";

import { Suspense, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";

export type House3DProps = {
  name?: string;
  bedrooms?: number;
  autoRotate?: boolean;
  className?: string;
  height?: number;
};

/** Illustrative 3D model for landed homes (terrace / semi-D / bungalow). */
export default function House3D({
  name = "Residence",
  bedrooms = 4,
  autoRotate = true,
  className,
  height = 380,
}: House3DProps) {
  const [rotate, setRotate] = useState(autoRotate);
  const rooms = Math.max(3, Math.min(8, bedrooms));

  return (
    <div className={className}>
      <div className="relative overflow-hidden rounded-lg border bg-[#f6f7f7]" style={{ height }}>
        <Canvas shadows dpr={[1, 1.75]} camera={{ position: [13, 9, 13], fov: 40 }}>
          <color attach="background" args={["#f6f7f7"]} />
          <ambientLight intensity={0.8} />
          <directionalLight position={[16, 22, 10]} intensity={1.3} castShadow shadow-mapSize={[1024, 1024]} />
          <directionalLight position={[-12, 14, -10]} intensity={0.4} />
          <Suspense fallback={null}>
            {/* ground */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[50, 50]} />
              <meshStandardMaterial color="#eef0f0" roughness={1} />
            </mesh>
            {/* driveway */}
            <mesh position={[0, 0.02, 7.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[5, 7]} />
              <meshStandardMaterial color="#d9dcdd" roughness={0.9} />
            </mesh>
            {/* main body */}
            <mesh position={[0, 2.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[9, 4.2, 7]} />
              <meshStandardMaterial color="#f2f3f3" roughness={0.75} />
            </mesh>
            {/* upper setback volume */}
            <mesh position={[-1.5, 5.35, -0.8]} castShadow receiveShadow>
              <boxGeometry args={[6, 1.9, 4.6]} />
              <meshStandardMaterial color="#eceeee" roughness={0.75} />
            </mesh>
            {/* roof */}
            <mesh position={[-1.5, 6.75, -0.8]} rotation={[0, Math.PI / 4, 0]} castShadow>
              <coneGeometry args={[4.6, 1.7, 4]} />
              <meshStandardMaterial color="#3c454d" roughness={0.7} />
            </mesh>
            {/* bronze accent band */}
            <mesh position={[0, 2.0, 3.52]}>
              <boxGeometry args={[9, 0.22, 0.06]} />
              <meshStandardMaterial color="#A88B63" metalness={0.4} roughness={0.35} />
            </mesh>
            {/* windows */}
            {Array.from({ length: rooms - 1 }).map((_, i) => (
              <group key={i}>
                <mesh position={[-3 + i * 2, 3.1, 3.52]}>
                  <boxGeometry args={[1.15, 1.15, 0.08]} />
                  <meshStandardMaterial color="#b9c2c8" metalness={0.2} roughness={0.3} />
                </mesh>
                <mesh position={[-3 + i * 2, 1.35, 3.52]}>
                  <boxGeometry args={[1.15, 1.15, 0.08]} />
                  <meshStandardMaterial color="#b9c2c8" metalness={0.2} roughness={0.3} />
                </mesh>
              </group>
            ))}
            {/* car porch */}
            <mesh position={[0, 0.15, 5.4]} castShadow>
              <boxGeometry args={[5, 0.3, 3.4]} />
              <meshStandardMaterial color="#e2e4e5" roughness={0.85} />
            </mesh>
            <mesh position={[2.2, 1.7, 5.4]} castShadow>
              <cylinderGeometry args={[0.14, 0.14, 3.2, 10]} />
              <meshStandardMaterial color="#3c454d" />
            </mesh>
            {/* garden trees */}
            {[[-7, -4.4], [-8, 0], [7.6, -3.8]].map(([x, z], i) => (
              <group key={i} position={[x, 0, z]}>
                <mesh position={[0, 0.7, 0]}>
                  <cylinderGeometry args={[0.14, 0.18, 1.4, 8]} />
                  <meshStandardMaterial color="#6d5738" />
                </mesh>
                <mesh position={[0, 2, 0]} castShadow>
                  <sphereGeometry args={[1.05, 16, 12]} />
                  <meshStandardMaterial color="#5d7b5a" roughness={0.9} />
                </mesh>
              </group>
            ))}
            <OrbitControls
              makeDefault
              autoRotate={rotate}
              autoRotateSpeed={1.1}
              enablePan
              minDistance={8}
              maxDistance={40}
              maxPolarAngle={Math.PI / 2.05}
              target={[0, 2.4, 0]}
            />
          </Suspense>
        </Canvas>
        <div className="pointer-events-none absolute left-3 top-3 rounded-md bg-charcoal/85 px-3 py-1.5 text-white backdrop-blur">
          <p className="font-serif text-sm font-semibold">{name}</p>
          <p className="text-[10px] uppercase tracking-wider text-white/60">Illustrative 3D model · {bedrooms} bedrooms</p>
        </div>
        <button
          onClick={() => setRotate((isRotating) => !isRotating)}
          className="absolute bottom-3 right-3 rounded-md border bg-card/95 px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur transition-colors hover:bg-muted"
          aria-pressed={rotate}
        >
          {rotate ? "Pause rotation" : "Resume rotation"}
        </button>
      </div>
    </div>
  );
}
