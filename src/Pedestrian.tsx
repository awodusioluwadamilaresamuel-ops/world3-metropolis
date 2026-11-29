import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { dayState, mulberry32 } from "./world";

/* Procedural townsfolk: every NPC gets its own look and routine.
   These are stand-ins until real character models arrive. */

type NpcProps = {
  x: number;
  z: number;
  zMin: number; // walkers turn around at these limits
  zMax: number;
  speed: number;
  dir: 1 | -1;
  seed: number;
  mode?: "walk" | "stand";
  hours?: "day" | "night" | "always";
};

const SKIN = ["#f1c9a5", "#e0ac84", "#c68b62", "#a8714a", "#f6d6b8"];
const HAIR = ["#1b1b24", "#3a2a22", "#6b4a2e", "#c9a45a", "#8a3a4a", "#4a5a8a", "#d8d8e0"];
const TOPS = ["#e8e2d0", "#5a7fb8", "#c8543a", "#4a9a78", "#8a5ab8", "#d8a83a", "#2e3a52", "#d86a8a"];
const BOTTOMS = ["#2e3a52", "#3a3a44", "#5a4a3a", "#2a4a58", "#6a5a78"];

const geo = {
  torso: new THREE.CapsuleGeometry(0.2, 0.5, 4, 8),
  head: new THREE.SphereGeometry(0.17, 14, 12),
  hairCap: new THREE.SphereGeometry(0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
  hairLong: new THREE.CapsuleGeometry(0.12, 0.3, 3, 6),
  bun: new THREE.SphereGeometry(0.08, 8, 8),
  arm: new THREE.CapsuleGeometry(0.06, 0.38, 3, 6),
  leg: new THREE.CapsuleGeometry(0.085, 0.45, 3, 6),
  skirt: new THREE.CylinderGeometry(0.17, 0.3, 0.42, 10),
  bag: new THREE.BoxGeometry(0.22, 0.22, 0.1),
};

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string) {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
    matCache.set(color, m);
  }
  return m;
}

export default function Npc({
  x,
  z,
  zMin,
  zMax,
  speed,
  dir,
  seed,
  mode = "walk",
  hours = "always",
}: NpcProps) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const heading = useRef(dir);

  const look = useMemo(() => {
    const r = mulberry32(seed * 97 + 13);
    const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
    return {
      skin: pick(SKIN),
      hair: pick(HAIR),
      top: pick(TOPS),
      bottom: pick(BOTTOMS),
      scale: 0.9 + r() * 0.2,
      hairStyle: Math.floor(r() * 3), // cap / long / bun
      skirt: r() > 0.6,
      bag: r() > 0.55,
      phase: r() * 6.28,
    };
  }, [seed]);

  useFrame((state, rawDelta) => {
    const g = group.current;
    if (!g) return;
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    // Simple daily routine: some people are only out by day or by night.
    if (hours !== "always") {
      g.visible = hours === "day" ? dayState.t > 0.45 : dayState.t < 0.55;
    }

    if (mode === "walk") {
      g.position.z += speed * heading.current * delta;
      if (g.position.z > zMax) heading.current = -1;
      if (g.position.z < zMin) heading.current = 1;
      g.rotation.y = heading.current > 0 ? 0 : Math.PI;

      const swing = Math.sin(t * speed * 4.2 + look.phase) * 0.55;
      if (legL.current) legL.current.rotation.x = swing;
      if (legR.current) legR.current.rotation.x = -swing;
      if (armL.current) armL.current.rotation.x = -swing * 0.8;
      if (armR.current) armR.current.rotation.x = swing * 0.8;
      if (body.current) {
        body.current.position.y = Math.abs(Math.sin(t * speed * 4.2 + look.phase)) * 0.03;
      }
    } else if (body.current) {
      // Standing: gentle breathing sway.
      body.current.position.y = Math.sin(t * 1.4 + look.phase) * 0.008;
      if (armL.current) armL.current.rotation.x = Math.sin(t * 0.9 + look.phase) * 0.05;
    }
  });

  return (
    <group
      ref={group}
      position={[x, 0, z]}
      rotation={[0, dir > 0 ? 0 : Math.PI, 0]}
      scale={look.scale}
    >
      <group ref={body}>
        <mesh geometry={geo.torso} material={mat(look.top)} position={[0, 1.05, 0]} />
        <mesh geometry={geo.head} material={mat(look.skin)} position={[0, 1.72, 0]} />

        {look.hairStyle === 0 && (
          <mesh geometry={geo.hairCap} material={mat(look.hair)} position={[0, 1.74, -0.01]} />
        )}
        {look.hairStyle === 1 && (
          <>
            <mesh geometry={geo.hairCap} material={mat(look.hair)} position={[0, 1.74, -0.01]} />
            <mesh geometry={geo.hairLong} material={mat(look.hair)} position={[0, 1.55, -0.12]} />
          </>
        )}
        {look.hairStyle === 2 && (
          <>
            <mesh geometry={geo.hairCap} material={mat(look.hair)} position={[0, 1.74, -0.01]} />
            <mesh geometry={geo.bun} material={mat(look.hair)} position={[0, 1.96, -0.04]} />
          </>
        )}

        <group ref={armL} position={[-0.27, 1.32, 0]}>
          <mesh geometry={geo.arm} material={mat(look.top)} position={[0, -0.22, 0]} />
        </group>
        <group ref={armR} position={[0.27, 1.32, 0]}>
          <mesh geometry={geo.arm} material={mat(look.top)} position={[0, -0.22, 0]} />
        </group>

        {look.skirt ? (
          <mesh geometry={geo.skirt} material={mat(look.bottom)} position={[0, 0.62, 0]} />
        ) : null}

        <group ref={legL} position={[-0.1, 0.72, 0]}>
          <mesh
            geometry={geo.leg}
            material={mat(look.skirt ? look.skin : look.bottom)}
            position={[0, -0.28, 0]}
          />
        </group>
        <group ref={legR} position={[0.1, 0.72, 0]}>
          <mesh
            geometry={geo.leg}
            material={mat(look.skirt ? look.skin : look.bottom)}
            position={[0, -0.28, 0]}
          />
        </group>

        {look.bag && (
          <mesh geometry={geo.bag} material={mat(look.bottom)} position={[0.28, 0.95, 0.05]} />
        )}
      </group>
    </group>
  );
}
