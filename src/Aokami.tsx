import { useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { Float, Text } from "@react-three/drei";
import * as THREE from "three";
import { Glow, LightPool, Slab, getSignTexture, lerp, useGame } from "./common";
import {
  Building,
  Road,
  Skyline,
  Streetlight,
  Torii,
  Tree,
  VendingMachine,
} from "./Modern";
import Npc from "./Pedestrian";
import {
  CEDARS,
  CENTRAL_LIGHTS,
  CENTRAL_ROADS,
  CENTRAL_TREES,
  CLOCK_TOWER,
  COAST,
  DISCOVERIES,
  ECHO_LOT,
  FOX,
  HOUSES,
  MODERN_BUILDINGS,
  PLAZA,
  PLATFORM,
  SENTO,
  SHRINE_HALL,
  STAIRS,
  STONE_LANTERNS,
  TORII_GATES,
  VENDING,
  dayState,
  playerPos,
} from "./world";
import type { HouseData } from "./world";

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
/** Only draws a district while the player is near it (keeps phones fast). */
function DistrictGroup({
  zFrom,
  zTo,
  margin = 110,
  children,
}: {
  zFrom: number;
  zTo: number;
  margin?: number;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (ref.current) {
      const z = playerPos.z;
      ref.current.visible = z < zFrom + margin && z > zTo - margin;
    }
  });
  return <group ref={ref}>{children}</group>;
}

function Disc({
  position,
  radius,
  night,
  day,
}: {
  position: [number, number, number];
  radius: number;
  night: string;
  day: string;
}) {
  const material = useRef<THREE.MeshStandardMaterial>(null);
  const colors = useMemo(
    () => [new THREE.Color(night), new THREE.Color(day)] as const,
    [night, day]
  );
  useFrame(() => {
    material.current?.color.lerpColors(colors[0], colors[1], dayState.t);
  });
  return (
    <mesh position={position}>
      <cylinderGeometry args={[radius, radius, 0.1, 40]} />
      <meshStandardMaterial ref={material} color={night} roughness={0.9} />
    </mesh>
  );
}

/** Warm window light: bright at night, faint by day. */
function WarmPane({
  position,
  size,
  rotation = [0, 0, 0],
  color = "#ffcf7a",
}: {
  position: [number, number, number];
  size: [number, number];
  rotation?: [number, number, number];
  color?: string;
}) {
  const material = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    if (material.current) material.current.opacity = lerp(1, 0.25, dayState.t);
  });
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={size} />
      <meshBasicMaterial
        ref={material}
        color={color}
        transparent
        toneMapped={false}
      />
    </mesh>
  );
}

function LaneMarks({ zs }: { zs: number[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    zs.forEach((z, i) => {
      m.makeTranslation(0, 0.075, z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [zs]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, zs.length]} frustumCulled={false}>
      <boxGeometry args={[0.09, 0.02, 1.05]} />
      <meshBasicMaterial color="#ffd36a" />
    </instancedMesh>
  );
}

let clockTex: THREE.CanvasTexture | null = null;
function getClockTexture() {
  if (clockTex) return clockTex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4ecd8";
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "#2a1f1a";
  g.lineWidth = 10;
  g.beginPath();
  g.arc(128, 128, 112, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 6;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92);
    g.lineTo(128 + Math.sin(a) * 106, 128 - Math.cos(a) * 106);
    g.stroke();
  }
  g.lineWidth = 9;
  g.beginPath(); // hour hand (about ten)
  g.moveTo(128, 128);
  g.lineTo(128 + Math.sin(-1.05) * 56, 128 - Math.cos(-1.05) * 56);
  g.stroke();
  g.lineWidth = 6;
  g.beginPath(); // minute hand
  g.moveTo(128, 128);
  g.lineTo(128 + Math.sin(0.35) * 84, 128 - Math.cos(0.35) * 84);
  g.stroke();
  clockTex = new THREE.CanvasTexture(c);
  clockTex.colorSpace = THREE.SRGBColorSpace;
  return clockTex;
}

/* ------------------------------------------------------------------ */
/*  Landmark: Clock Tower (Aokami Central)                             */
/* ------------------------------------------------------------------ */
function ClockTower() {
  const tex = useMemo(() => getClockTexture(), []);
  const faces: [number, number, number, number][] = [
    [0, 1.31, 0, 0],
    [0, -1.31, 0, Math.PI],
    [1.31, 0, 0, Math.PI / 2],
    [-1.31, 0, 0, -Math.PI / 2],
  ];
  return (
    <group position={[CLOCK_TOWER.x, 0, CLOCK_TOWER.z]}>
      <mesh position={[0, 2.5, 0]}>
        <boxGeometry args={[3.2, 5, 3.2]} />
        <meshStandardMaterial color="#8a4a3a" roughness={0.85} />
      </mesh>
      <mesh position={[0, 11, 0]}>
        <boxGeometry args={[2, 12, 2]} />
        <meshStandardMaterial color="#a05a44" roughness={0.85} />
      </mesh>
      <mesh position={[0, 17.5, 0]}>
        <boxGeometry args={[2.8, 3, 2.8]} />
        <meshStandardMaterial color="#6b3a2e" roughness={0.8} />
      </mesh>
      {faces.map(([fx, fz, , ry], i) => (
        <mesh key={i} position={[fx * 1.07, 17.5, fz * 1.07]} rotation={[0, ry, 0]}>
          <circleGeometry args={[1.2, 28]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, 20.6, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[2.3, 3.2, 4]} />
        <meshStandardMaterial color="#2e4a5a" roughness={0.6} />
      </mesh>
      <mesh position={[0, 22.8, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 1.4, 6]} />
        <meshStandardMaterial color="#d8c36a" metalness={0.7} />
      </mesh>
      <Glow position={[0, 17.5, 0]} color="#ffe3a0" size={9} opacity={0.5} dayKeep={0.05} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Old town                                                           */
/* ------------------------------------------------------------------ */
function Machiya({ x, z, width, depth, height, color, roof, facing: f, shop }: HouseData) {
  const ang = 0.45;
  const half = width / 2 + 0.55;
  const dy = half * Math.tan(ang);
  const len = half / Math.cos(ang);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      <mesh position={[f * (width / 2 + 0.01), height * 0.72, 0]} rotation={[0, f * (Math.PI / 2), 0]}>
        <planeGeometry args={[depth * 0.9, 1.3]} />
        <meshStandardMaterial color="#d8cdb4" roughness={0.9} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[(s * half) / 2, height + dy / 2 + 0.05, 0]}
          rotation={[0, 0, -s * ang]}
        >
          <boxGeometry args={[len, 0.16, depth + 0.9]} />
          <meshStandardMaterial color={roof} roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[f * (width / 2 + 0.45), 2.35, 0]}>
        <boxGeometry args={[0.9, 0.1, depth * 0.8]} />
        <meshStandardMaterial color={roof} roughness={0.7} />
      </mesh>
      <mesh position={[f * (width / 2 + 0.02), 1.0, 0]} rotation={[0, f * (Math.PI / 2), 0]}>
        <planeGeometry args={[depth * 0.55, 1.8]} />
        <meshStandardMaterial color="#2a1e1a" roughness={0.9} />
      </mesh>
      {shop && (
        <mesh position={[f * (width / 2 + 0.05), 1.7, 0]} rotation={[0, f * (Math.PI / 2), 0]}>
          <planeGeometry args={[depth * 0.5, 0.7]} />
          <meshStandardMaterial color="#27406e" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}
      <WarmPane
        position={[f * (width / 2 + 0.03), height * 0.72, depth * 0.24]}
        size={[0.8, 0.7]}
        rotation={[0, f * (Math.PI / 2), 0]}
      />
      <WarmPane
        position={[f * (width / 2 + 0.03), height * 0.72, -depth * 0.24]}
        size={[0.8, 0.7]}
        rotation={[0, f * (Math.PI / 2), 0]}
      />
      <mesh position={[f * (width / 2 + 0.3), 2.0, depth * 0.34]} scale={[1, 1.35, 1]}>
        <sphereGeometry args={[0.15, 10, 8]} />
        <meshBasicMaterial color="#ff4a2e" toneMapped={false} />
      </mesh>
      <Glow
        position={[f * (width / 2 + 0.5), 1.8, depth * 0.34]}
        color="#ff8a4d"
        size={2.2}
        opacity={0.6}
      />
    </group>
  );
}

function Smoke() {
  const puffs = useRef<(THREE.Sprite | null)[]>([]);
  const map = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,0.9)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    puffs.current.forEach((puff, i) => {
      if (!puff) return;
      const f = (t * 0.09 + i / 5) % 1;
      puff.position.set(Math.sin(t * 0.4 + i) * 0.5 + f * 2.2, 16.8 + f * 8, 0);
      const s = 1.6 + f * 3.4;
      puff.scale.set(s, s, 1);
      (puff.material as THREE.SpriteMaterial).opacity =
        (1 - f) * lerp(0.42, 0.12, dayState.t);
    });
  });

  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <sprite
          key={i}
          ref={(s) => {
            puffs.current[i] = s;
          }}
        >
          <spriteMaterial map={map} color="#c9cdd8" transparent depthWrite={false} />
        </sprite>
      ))}
    </>
  );
}

function Bathhouse() {
  const half = SENTO.w / 2 + 1.0;
  const ang = 0.42;
  const dy = half * Math.tan(ang);
  const len = half / Math.cos(ang);
  const sign = useMemo(() => getSignTexture("ゆ", "#ff7a9a"), []);
  return (
    <group position={[SENTO.x, 0, SENTO.z]}>
      <mesh position={[0, SENTO.h / 2, 0]}>
        <boxGeometry args={[SENTO.w, SENTO.h, SENTO.d]} />
        <meshStandardMaterial color="#7a5c44" roughness={0.85} />
      </mesh>
      <mesh position={[SENTO.w / 2 + 0.02, SENTO.h * 0.7, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[SENTO.d * 0.85, 2.2]} />
        <meshStandardMaterial color="#d8cdb4" roughness={0.9} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(s * half) / 2, SENTO.h + dy / 2 + 0.05, 0]} rotation={[0, 0, -s * ang]}>
          <boxGeometry args={[len, 0.2, SENTO.d + 1.2]} />
          <meshStandardMaterial color="#3b4452" roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[SENTO.w / 2 + 0.6, 2.6, 0]}>
        <boxGeometry args={[1.4, 0.14, 3.6]} />
        <meshStandardMaterial color="#3b4452" />
      </mesh>
      <mesh position={[SENTO.w / 2 + 0.03, 1.2, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[3.2, 2.3]} />
        <meshStandardMaterial color="#27406e" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <WarmPane position={[SENTO.w / 2 + 0.04, 4.6, -1.8]} size={[1.2, 1]} rotation={[0, Math.PI / 2, 0]} />
      <WarmPane position={[SENTO.w / 2 + 0.04, 4.6, 1.8]} size={[1.2, 1]} rotation={[0, Math.PI / 2, 0]} />
      {/* chimney */}
      <group position={[-2.2, 0, -1.5]}>
        <mesh position={[0, 8, 0]}>
          <cylinderGeometry args={[0.55, 0.8, 16, 12]} />
          <meshStandardMaterial color="#8a4a3a" roughness={0.9} />
        </mesh>
        <mesh position={[0, 15.7, 0]}>
          <cylinderGeometry args={[0.7, 0.55, 0.5, 12]} />
          <meshStandardMaterial color="#5a3228" />
        </mesh>
        <Smoke />
      </group>
      {/* blade sign + lanterns */}
      <group position={[SENTO.w / 2 + 0.7, 4.2, SENTO.d / 2 - 0.3]}>
        <mesh position={[0, 0, 0.01]}>
          <planeGeometry args={[0.8, 1.1]} />
          <meshBasicMaterial map={sign} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0, -0.01]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.8, 1.1]} />
          <meshBasicMaterial map={sign} toneMapped={false} />
        </mesh>
        <Glow position={[0, 0, 0]} color="#ff7a9a" size={3} opacity={0.5} />
      </group>
      {[-1, 1].map((s) => (
        <group key={s} position={[SENTO.w / 2 + 0.3, 2.0, s * 1.9]}>
          <mesh scale={[1, 1.35, 1]}>
            <sphereGeometry args={[0.2, 10, 8]} />
            <meshBasicMaterial color="#ff4a2e" toneMapped={false} />
          </mesh>
          <Glow position={[0.2, 0, 0]} color="#ff8a4d" size={2.4} opacity={0.6} />
        </group>
      ))}
    </group>
  );
}

function EchoCinema() {
  const body = useRef<THREE.MeshBasicMaterial>(null);
  const edges = useRef<THREE.LineBasicMaterial>(null);
  const group = useRef<THREE.Group>(null);
  const game = useGame();
  const found = game.found.has("echo-cinema");
  const edgeGeo = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(6.4, 7.5, 5.6)),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const night = 1 - dayState.t;
    const flicker =
      0.12 + 0.08 * Math.sin(t * 6.3) * Math.sin(t * 2.1) + (Math.sin(t * 13) > 0.93 ? 0.2 : 0);
    const base = (found ? 0.32 : 0.18) + flicker;
    if (body.current) body.current.opacity = night * base * 0.55;
    if (edges.current) edges.current.opacity = night * Math.min(1, base * 3.2);
    if (group.current) group.current.visible = night > 0.05;
  });

  return (
    <>
      {/* Daytime: an empty lot with a rope fence and a bare foundation */}
      <group position={[ECHO_LOT.x, 0, ECHO_LOT.z]}>
        <mesh position={[0, 0.09, 0]}>
          <boxGeometry args={[6.2, 0.18, 5.4]} />
          <meshStandardMaterial color="#6a6a74" roughness={0.95} />
        </mesh>
        {[-2.6, 2.6].map((px) =>
          [-2.2, 2.2].map((pz) => (
            <mesh key={`${px}${pz}`} position={[px, 0.55, pz]}>
              <boxGeometry args={[0.18, 1.1, 0.18]} />
              <meshStandardMaterial color="#c9b25a" />
            </mesh>
          ))
        )}
      </group>

      {/* Night: the cinema that is no longer there */}
      <group ref={group} position={[ECHO_LOT.x, 3.75, ECHO_LOT.z]} visible={false}>
        <mesh>
          <boxGeometry args={[6.4, 7.5, 5.6]} />
          <meshBasicMaterial
            ref={body}
            color="#7ff0ff"
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
        <lineSegments geometry={edgeGeo}>
          <lineBasicMaterial
            ref={edges}
            color="#b8fbff"
            transparent
            opacity={0}
            toneMapped={false}
          />
        </lineSegments>
        <mesh position={[-3.25, 1.2, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[4.2, 1.2]} />
          <meshBasicMaterial color="#ffe3a0" transparent opacity={0.6} toneMapped={false} />
        </mesh>
        <Glow position={[0, 0, 0]} color="#6fe8ff" size={14} opacity={0.35} dayKeep={0} />
      </group>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Shrine                                                             */
/* ------------------------------------------------------------------ */
function StoneLantern({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.25, 0]}>
        <boxGeometry args={[0.6, 0.5, 0.6]} />
        <meshStandardMaterial color="#8a8a96" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.95, 0]}>
        <cylinderGeometry args={[0.13, 0.17, 0.9, 8]} />
        <meshStandardMaterial color="#8a8a96" roughness={0.95} />
      </mesh>
      <mesh position={[0, 1.6, 0]}>
        <boxGeometry args={[0.45, 0.4, 0.45]} />
        <meshBasicMaterial color="#ffd98a" toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.95, 0]}>
        <boxGeometry args={[0.75, 0.14, 0.75]} />
        <meshStandardMaterial color="#8a8a96" roughness={0.95} />
      </mesh>
      <Glow position={[0, 1.6, 0]} color="#ffcf7a" size={2.2} opacity={0.6} />
    </group>
  );
}

function Shrine() {
  const ang = 0.4;
  const half = SHRINE_HALL.d / 2 + 1.5;
  const dy = half * Math.tan(ang);
  const len = half / Math.cos(ang);
  const baseY = PLATFORM.h;
  const steps = Math.round((STAIRS.zStart - STAIRS.zEnd) / STAIRS.step);
  const platformDepth = PLATFORM.zFront - PLATFORM.zBack;
  return (
    <group>
      {Array.from({ length: steps }).map((_, k) => (
        <mesh
          key={k}
          position={[0, ((k + 1) * STAIRS.rise) / 2, STAIRS.zStart - (k + 0.5) * STAIRS.step]}
        >
          <boxGeometry args={[STAIRS.halfWidth * 2, (k + 1) * STAIRS.rise, STAIRS.step]} />
          <meshStandardMaterial color="#9a9aa8" roughness={0.95} />
        </mesh>
      ))}
      <mesh position={[0, PLATFORM.h / 2, (PLATFORM.zFront + PLATFORM.zBack) / 2]}>
        <boxGeometry args={[PLATFORM.halfWidth * 2, PLATFORM.h, platformDepth]} />
        <meshStandardMaterial color="#8c8c9a" roughness={0.95} />
      </mesh>

      <group position={[SHRINE_HALL.x, baseY, SHRINE_HALL.z]}>
        <mesh position={[0, SHRINE_HALL.h / 2, 0]}>
          <boxGeometry args={[SHRINE_HALL.w, SHRINE_HALL.h, SHRINE_HALL.d]} />
          <meshStandardMaterial color="#e8dcc4" roughness={0.9} />
        </mesh>
        {[-3.4, -1.1, 1.1, 3.4].map((px) => (
          <mesh key={px} position={[px, SHRINE_HALL.h / 2, SHRINE_HALL.d / 2 + 0.25]}>
            <cylinderGeometry args={[0.2, 0.2, SHRINE_HALL.h, 10]} />
            <meshStandardMaterial color="#b83a2a" roughness={0.6} />
          </mesh>
        ))}
        {[-1, 1].map((s) => (
          <mesh
            key={s}
            position={[0, SHRINE_HALL.h + dy / 2 + 0.05, (s * half) / 2]}
            rotation={[s * ang, 0, 0]}
          >
            <boxGeometry args={[SHRINE_HALL.w + 3, 0.22, len]} />
            <meshStandardMaterial color="#2f3846" roughness={0.7} />
          </mesh>
        ))}
        <mesh position={[0, 0.5, SHRINE_HALL.d / 2 + 1.1]}>
          <boxGeometry args={[2.2, 0.9, 0.9]} />
          <meshStandardMaterial color="#6d5a48" roughness={0.9} />
        </mesh>
        <mesh position={[0, SHRINE_HALL.h - 0.4, SHRINE_HALL.d / 2 + 0.6]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.1, 0.1, 5, 8]} />
          <meshStandardMaterial color="#e8e0c8" />
        </mesh>
        {[-2.2, 2.2].map((lx) => (
          <group key={lx} position={[lx, SHRINE_HALL.h - 0.9, SHRINE_HALL.d / 2 + 1.0]}>
            <mesh scale={[1, 1.3, 1]}>
              <sphereGeometry args={[0.22, 10, 8]} />
              <meshBasicMaterial color="#ff5a3a" toneMapped={false} />
            </mesh>
            <Glow position={[0, 0, 0.1]} color="#ff8a4d" size={3} opacity={0.6} />
          </group>
        ))}
      </group>
    </group>
  );
}

function FoxStatue() {
  const game = useGame();
  const found = game.found.has("fox");
  const stone = "#7d8a7a";
  return (
    <group position={[FOX.x, 0, FOX.z]} rotation={[0, 0.6, 0]}>
      <mesh position={[0, 0.2, 0]}>
        <boxGeometry args={[0.9, 0.4, 0.9]} />
        <meshStandardMaterial color="#6f7a6c" roughness={1} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <boxGeometry args={[0.45, 0.6, 0.7]} />
        <meshStandardMaterial color={stone} roughness={1} />
      </mesh>
      <mesh position={[0, 1.1, 0.25]}>
        <boxGeometry args={[0.35, 0.32, 0.4]} />
        <meshStandardMaterial color={stone} roughness={1} />
      </mesh>
      {[-0.12, 0.12].map((ex) => (
        <mesh key={ex} position={[ex, 1.35, 0.2]}>
          <coneGeometry args={[0.08, 0.22, 4]} />
          <meshStandardMaterial color={stone} roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 0.9, 0.38]}>
        <boxGeometry args={[0.4, 0.14, 0.12]} />
        <meshStandardMaterial color="#b83a2a" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.9, 1.0, 0.1, 8]} />
        <meshStandardMaterial color="#3f6a3a" roughness={1} />
      </mesh>
      {found && <Glow position={[0, 0.9, 0]} color="#9ff2c0" size={3} opacity={0.45} />}
    </group>
  );
}

function Forest() {
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  const crownMat = useRef<THREE.MeshStandardMaterial>(null);
  const colors = useMemo(() => [new THREE.Color("#0f2e2a"), new THREE.Color("#2f7a52")] as const, []);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    CEDARS.forEach((c, i) => {
      trunks.current?.setMatrixAt(
        i,
        m.compose(new THREE.Vector3(c.x, 1.2 * c.s, c.z), q, new THREE.Vector3(c.s, c.s, c.s))
      );
      crowns.current?.setMatrixAt(
        i,
        m.compose(new THREE.Vector3(c.x, 5.2 * c.s, c.z), q, new THREE.Vector3(c.s, c.s, c.s))
      );
    });
    if (trunks.current) trunks.current.instanceMatrix.needsUpdate = true;
    if (crowns.current) crowns.current.instanceMatrix.needsUpdate = true;
  }, []);

  useFrame(() => {
    crownMat.current?.color.lerpColors(colors[0], colors[1], dayState.t);
  });

  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, undefined, CEDARS.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.22, 0.32, 2.4, 6]} />
        <meshStandardMaterial color="#4a3426" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[undefined, undefined, CEDARS.length]} frustumCulled={false}>
        <coneGeometry args={[1.7, 7.5, 7]} />
        <meshStandardMaterial ref={crownMat} color="#0f2e2a" roughness={0.95} />
      </instancedMesh>
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Coast                                                              */
/* ------------------------------------------------------------------ */
function Sea() {
  const material = useRef<THREE.MeshStandardMaterial>(null);
  const colors = useMemo(() => [new THREE.Color("#0d2a5a"), new THREE.Color("#2f9ad8")] as const, []);
  useFrame(() => {
    material.current?.color.lerpColors(colors[0], colors[1], dayState.t);
  });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.1, -245]}>
      <planeGeometry args={[400, 120]} />
      <meshStandardMaterial ref={material} color="#0d2a5a" roughness={0.25} metalness={0.2} />
    </mesh>
  );
}

function BeachHut({ x, z, color }: { x: number; z: number; color: string }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.1, 0]}>
        <boxGeometry args={[3, 2.2, 2.6]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      <mesh position={[0, 2.6, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[2.6, 1.3, 4]} />
        <meshStandardMaterial color="#c8543a" roughness={0.8} />
      </mesh>
      <WarmPane position={[0, 1.2, 1.32]} size={[0.8, 0.8]} />
    </group>
  );
}

function Lighthouse() {
  const beam = useRef<THREE.Group>(null);
  const beamMat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((state) => {
    if (beam.current) beam.current.rotation.y = state.clock.elapsedTime * 0.9;
    if (beamMat.current) beamMat.current.opacity = lerp(0.32, 0.0, dayState.t);
  });
  const { x, z } = COAST.lighthouse;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.5, 0]} scale={[4.4, 1.5, 4.4]}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#5c6270" roughness={1} />
      </mesh>
      {[0, 1, 2].map((k) => (
        <mesh key={k} position={[0, 2.5 + k * 3.6, 0]}>
          <cylinderGeometry args={[1.5 - k * 0.2, 1.7 - k * 0.2, 3.6, 14]} />
          <meshStandardMaterial color={k % 2 === 0 ? "#f2f0ea" : "#c8403a"} roughness={0.7} />
        </mesh>
      ))}
      <mesh position={[0, 13.5, 0]}>
        <cylinderGeometry args={[1.5, 1.5, 0.3, 14]} />
        <meshStandardMaterial color="#2a2f3a" />
      </mesh>
      <mesh position={[0, 14.5, 0]}>
        <cylinderGeometry args={[0.9, 0.9, 1.8, 12]} />
        <meshBasicMaterial color="#fff2b0" toneMapped={false} />
      </mesh>
      <mesh position={[0, 16.1, 0]}>
        <coneGeometry args={[1.3, 1.5, 12]} />
        <meshStandardMaterial color="#c8403a" />
      </mesh>
      <Glow position={[0, 14.5, 0]} color="#fff0a0" size={14} opacity={0.8} dayKeep={0.15} />
      <group ref={beam} position={[0, 14.5, 0]}>
        <mesh position={[0, 0, 14]}>
          <boxGeometry args={[1.2, 0.6, 28]} />
          <meshBasicMaterial
            ref={beamMat}
            color="#fff2b0"
            transparent
            opacity={0.3}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0, -14]}>
          <boxGeometry args={[1.2, 0.6, 28]} />
          <meshBasicMaterial
            color="#fff2b0"
            transparent
            opacity={0.18}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

function Boat({ x, z, ry }: { x: number; z: number; ry: number }) {
  return (
    <group position={[x, -0.02, z]} rotation={[0, ry, 0]}>
      <mesh position={[0, 0.25, 0]}>
        <boxGeometry args={[1.4, 0.5, 4]} />
        <meshStandardMaterial color="#e8e2d0" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.55, 0.4]}>
        <boxGeometry args={[1.0, 0.5, 1.2]} />
        <meshStandardMaterial color="#c8543a" roughness={0.8} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Mountains + beacons                                                */
/* ------------------------------------------------------------------ */
function Mountains() {
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#1a2a4a", roughness: 1, flatShading: true }),
    []
  );
  const colors = useMemo(() => [new THREE.Color("#1a2a4a"), new THREE.Color("#5f9a82")] as const, []);
  const list = useMemo(() => {
    const out: { x: number; z: number; r: number; h: number }[] = [];
    for (let z = 40; z > -270; z -= 34) {
      out.push({ x: -62 - ((z * 7) % 13), z, r: 22 + ((z * 3) % 9), h: 34 + ((z * 5) % 22) });
      out.push({ x: 62 + ((z * 11) % 13), z: z - 12, r: 22 + ((z * 5) % 9), h: 30 + ((z * 3) % 24) });
    }
    out.push({ x: -34, z: -214, r: 30, h: 58 });
    return out;
  }, []);
  useFrame(() => {
    material.color.lerpColors(colors[0], colors[1], dayState.t);
  });
  return (
    <>
      {list.map((m, i) => (
        <mesh key={i} position={[m.x, m.h / 2 - 1, m.z]} material={material}>
          <coneGeometry args={[Math.abs(m.r), Math.abs(m.h), 6]} />
        </mesh>
      ))}
    </>
  );
}

function Beacons() {
  const game = useGame();
  return (
    <>
      {DISCOVERIES.filter((d) => d.beacon && !game.found.has(d.id)).map((d) => (
        <group key={d.id} position={[d.x, 0, d.z]}>
          <mesh position={[0, 30, 0]}>
            <cylinderGeometry args={[0.25, 0.9, 60, 10, 1, true]} />
            <meshBasicMaterial
              color="#ffd76a"
              transparent
              opacity={0.28}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              fog={false}
              toneMapped={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <Glow position={[0, 1.2, 0]} color="#ffd76a" size={6} opacity={0.7} dayKeep={0.6} />
        </group>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  The whole of Aokami                                                */
/* ------------------------------------------------------------------ */
export default function Aokami() {
  const laneZs = useMemo(() => {
    const zs: number[] = [];
    for (let z = 24; z > -62; z -= 2.4) {
      if (Math.abs(z - PLAZA.z) < PLAZA.r + 0.6) continue;
      zs.push(z);
    }
    return zs;
  }, []);

  return (
    <>
      {/* Base ground, with a different surface per district */}
      <Slab position={[0, -0.14, -110]} size={[500, 0.02, 800]} night="#12162e" day="#7d8794" />
      <Slab position={[0, -0.08, -16]} size={[130, 0.04, 92]} night="#12162e" day="#7d8794" />
      <Slab position={[0, -0.08, -101]} size={[130, 0.04, 78]} night="#1d1f2c" day="#8a8470" />
      <Slab position={[0, -0.08, -172.5]} size={[130, 0.04, 65]} night="#12281f" day="#5f8f5a" />
      <Slab position={[0, -0.08, -233.5]} size={[26, 0.04, 57]} night="#2a2a3a" day="#d9c79a" />
      <Sea />
      <Mountains />
      <Beacons />

      {/* ---------------- Aokami Central ---------------- */}
      <DistrictGroup zFrom={30} zTo={-62}>
        <Slab position={[0, 0.02, -18]} size={[5.4, 0.08, 88]} night="#1f2744" day="#4a5060" roughness={0.35} metalness={0.2} />
        {[-1, 1].map((side) => (
          <Slab key={side} position={[side * 3.5, 0.04, -18]} size={[1.3, 0.18, 88]} night="#4b5d78" day="#a9b2bd" roughness={0.9} />
        ))}
        <LaneMarks zs={laneZs} />
        {CENTRAL_ROADS.map((z) => (
          <Road key={z} z={z} />
        ))}
        <Disc position={[PLAZA.x, 0.03, PLAZA.z]} radius={PLAZA.r} night="#3a3f55" day="#b8afa0" />
        <ClockTower />
        {MODERN_BUILDINGS.map((b, i) => (
          <Building key={i} {...b} />
        ))}
        {CENTRAL_LIGHTS.map((l, i) => (
          <group key={i}>
            <Streetlight x={l.x} z={l.z} color={l.color} />
            <LightPool x={l.x > 0 ? 3.4 : -3.4} z={l.z} color={l.color} />
          </group>
        ))}
        {VENDING.map((v) => (
          <VendingMachine key={`${v.x}-${v.z}`} x={v.x} z={v.z} color={v.c} />
        ))}
        {CENTRAL_TREES.map((t) => (
          <Tree key={`${t.x}-${t.z}`} x={t.x} z={t.z} sakura={t.sakura} />
        ))}
        <Skyline />
        <Float speed={1} floatIntensity={0.2}>
          <Text
            position={[0, 8, -9]}
            fontSize={0.46}
            maxWidth={8}
            textAlign="center"
            color="#ffffff"
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.035}
            outlineColor="#5b2bd0"
          >
            Welcome to Dray&rsquo;s World
          </Text>
          <Glow position={[0, 8, -9.2]} color="#8f6bff" size={9} opacity={0.4} dayKeep={0.2} />
        </Float>
        <Npc x={-3.5} z={6} zMin={-60} zMax={22} speed={1.1} dir={-1} seed={1} />
        <Npc x={3.5} z={-8} zMin={-60} zMax={22} speed={1.0} dir={1} seed={2} />
        <Npc x={-3.5} z={-50} zMin={-60} zMax={22} speed={0.9} dir={1} seed={3} />
        <Npc x={3.5} z={15} zMin={-60} zMax={22} speed={1.2} dir={-1} seed={4} hours="night" />
        <Npc x={-5.1} z={2} zMin={0} zMax={0} speed={0} dir={1} seed={5} mode="stand" hours="day" />
        <Npc x={5.1} z={-30} zMin={0} zMax={0} speed={0} dir={-1} seed={6} mode="stand" />
      </DistrictGroup>

      {/* ---------------- Hinode Old Town ---------------- */}
      <DistrictGroup zFrom={-62} zTo={-140}>
        <Slab position={[0, 0.02, -101]} size={[3.6, 0.08, 78]} night="#2c2a3a" day="#9a9088" roughness={0.95} />
        {HOUSES.map((h, i) => (
          <Machiya key={i} {...h} />
        ))}
        <Bathhouse />
        <EchoCinema />
        <Npc x={-1} z={-70} zMin={-136} zMax={-66} speed={0.9} dir={-1} seed={11} />
        <Npc x={1} z={-120} zMin={-136} zMax={-66} speed={1.0} dir={1} seed={12} />
        <Npc x={-0.8} z={-100} zMin={-136} zMax={-66} speed={0.8} dir={1} seed={13} hours="day" />
        <Npc x={0.8} z={-90} zMin={-136} zMax={-66} speed={1.1} dir={-1} seed={14} hours="night" />
        <Npc x={-2.4} z={-76} zMin={0} zMax={0} speed={0} dir={-1} seed={15} mode="stand" hours="day" />
        <Npc x={2.3} z={-110} zMin={0} zMax={0} speed={0} dir={1} seed={16} mode="stand" />
        <Npc x={-2.4} z={-92} zMin={0} zMax={0} speed={0} dir={-1} seed={17} mode="stand" hours="night" />
      </DistrictGroup>

      {/* ---------------- Aokami Shrine ---------------- */}
      <DistrictGroup zFrom={-140} zTo={-205}>
        <Slab position={[0, 0.02, -158]} size={[4, 0.08, 36]} night="#3b3a4a" day="#b9b2a2" roughness={1} />
        {TORII_GATES.map((g) => (
          <Torii key={g.z} z={g.z} scale={g.s} />
        ))}
        {STONE_LANTERNS.map((l) => (
          <StoneLantern key={`${l.x}-${l.z}`} x={l.x} z={l.z} />
        ))}
        <Shrine />
        <FoxStatue />
        <Npc x={1.2} z={-165} zMin={-178} zMax={-142} speed={0.8} dir={1} seed={21} />
        <Npc x={-2.2} z={-172} zMin={0} zMax={0} speed={0} dir={1} seed={22} mode="stand" hours="day" />
        <Npc x={2.4} z={-148} zMin={0} zMax={0} speed={0} dir={-1} seed={23} mode="stand" />
      </DistrictGroup>

      <DistrictGroup zFrom={-30} zTo={-210} margin={90}>
        <Forest />
      </DistrictGroup>

      {/* ---------------- Aokami Coast ---------------- */}
      <DistrictGroup zFrom={-205} zTo={-262}>
        <Slab position={[0, 0.03, -229]} size={[7, 0.1, 50]} night="#4a3a3a" day="#a8845a" roughness={0.9} />
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 3.6, 0.35, -229]}>
            <boxGeometry args={[0.08, 0.6, 50]} />
            <meshStandardMaterial color="#d8cdb4" roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[-17, 0.2, -226]}>
          <boxGeometry args={[12, 0.25, 3.2]} />
          <meshStandardMaterial color="#8a6a4a" roughness={0.9} />
        </mesh>
        <Boat x={-17} z={-231} ry={0.3} />
        <Boat x={-21} z={-221} ry={-0.2} />
        <BeachHut x={COAST.hutA.x} z={COAST.hutA.z} color="#e8dcc4" />
        <BeachHut x={COAST.hutB.x} z={COAST.hutB.z} color="#8fc4d8" />
        <BeachHut x={COAST.hutC.x} z={COAST.hutC.z} color="#e8c4a0" />
        <Lighthouse />
        <Npc x={-1.5} z={-215} zMin={-250} zMax={-208} speed={0.9} dir={-1} seed={31} />
        <Npc x={1.6} z={-240} zMin={-250} zMax={-208} speed={1.0} dir={1} seed={32} />
        <Npc x={3.1} z={-226} zMin={0} zMax={0} speed={0} dir={-1} seed={33} mode="stand" hours="day" />
      </DistrictGroup>
    </>
  );
}
