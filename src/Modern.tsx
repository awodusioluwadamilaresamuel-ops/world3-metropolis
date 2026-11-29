import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  Glow,
  Slab,
  getShopTexture,
  getSignTexture,
  getWindowTexture,
  lerp,
} from "./common";
import { dayState, mulberry32 } from "./world";
import type { BuildingData } from "./world";

/* ------------------------------------------------------------------ */
/*  Distant skyline (one instanced draw call)                          */
/* ------------------------------------------------------------------ */
export function Skyline() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useRef<THREE.MeshStandardMaterial>(null);

  const towers = useMemo(() => {
    const rng = mulberry32(7);
    const list: { x: number; z: number; w: number; d: number; h: number }[] =
      [];
    while (list.length < 64) {
      const angle = rng() * Math.PI * 2;
      const r = 30 + rng() * 34;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r - 20;
      if (Math.max(Math.abs(x), Math.abs(z + 20)) < 30 || z < -66) continue;
      list.push({
        x,
        z,
        w: 3 + rng() * 4,
        d: 3 + rng() * 4,
        h: 14 + rng() * rng() * 42,
      });
    }
    return list;
  }, []);

  const windowMap = useMemo(() => {
    const t = getWindowTexture(2).clone();
    t.repeat.set(2, 5);
    t.needsUpdate = true;
    return t;
  }, []);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    const tones = ["#2b3560", "#33295e", "#223a5e", "#3a2c66"];
    towers.forEach((t, i) => {
      m.compose(
        new THREE.Vector3(t.x, t.h / 2, t.z),
        q,
        new THREE.Vector3(t.w, t.h, t.d)
      );
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(tones[i % tones.length]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [towers]);

  useFrame(() => {
    const m = material.current;
    if (!m) return;
    m.emissiveIntensity = lerp(0.85, 0.08, dayState.t);
    m.color.setScalar(lerp(0.5, 1, dayState.t));
  });

  return (
    <>
      <instancedMesh
        ref={ref}
        args={[undefined, undefined, towers.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          ref={material}
          color="#ffffff"
          emissive="#ffffff"
          emissiveMap={windowMap}
          emissiveIntensity={0.85}
          roughness={0.7}
        />
      </instancedMesh>

      {towers
        .filter((t) => t.h > 36)
        .map((t, i) => (
          <Glow
            key={i}
            position={[t.x, t.h + 0.6, t.z]}
            color="#ff2a2a"
            size={3.2}
            opacity={0.95}
            dayKeep={0.3}
          />
        ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Buildings: windows + shopfront + blade sign + lanterns             */
/* ------------------------------------------------------------------ */
export function Building({
  x,
  z,
  height,
  width,
  depth,
  color,
  style,
  sign,
  signColor = "#ff3d9a",
}: BuildingData) {
  // +1 when the avenue is on the +x side of this building, -1 otherwise.
  const f = x < 0 ? 1 : -1;
  const shopTexture = useMemo(() => getShopTexture(), []);

  const built = useMemo(() => {
    const base = getWindowTexture(style);
    const bodyNight = new THREE.Color(color);
    const bodyDay = new THREE.Color(color).offsetHSL(0, -0.1, 0.34);

    const make = (repX: number) => {
      const t = base.clone();
      t.repeat.set(Math.max(1, Math.round(repX)), Math.max(1, height / 7.2));
      t.needsUpdate = true;
      return new THREE.MeshStandardMaterial({
        color,
        emissive: "#ffffff",
        emissiveMap: t,
        emissiveIntensity: 1.15,
        metalness: 0.2,
        roughness: 0.55,
      });
    };
    const roof = new THREE.MeshStandardMaterial({
      color: "#10162b",
      roughness: 0.8,
    });
    const sideX = make(depth / 3.6);
    const sideZ = make(width / 3.6);
    return {
      list: [sideX, sideX, roof, roof, sideZ, sideZ],
      walls: [sideX, sideZ],
      roof,
      bodyNight,
      bodyDay,
      roofNight: new THREE.Color("#10162b"),
      roofDay: new THREE.Color("#4a5470"),
    };
  }, [color, depth, width, height, style]);

  useFrame(() => {
    const t = dayState.t;
    for (const wall of built.walls) {
      wall.emissiveIntensity = lerp(1.15, 0.1, t);
      wall.color.lerpColors(built.bodyNight, built.bodyDay, t);
    }
    built.roof.color.lerpColors(built.roofNight, built.roofDay, t);
  });

  const signTex = useMemo(
    () => (sign ? getSignTexture(sign, signColor) : null),
    [sign, signColor]
  );

  const signH = sign ? Array.from(sign).length * 0.82 + 0.3 : 0;
  const signY = Math.min(
    height - signH / 2 - 0.4,
    3.6 + (Math.abs(x) % 3) * 0.9
  );
  const signX = f * (width / 2 + 0.28);
  const signZ = depth / 2 - 0.22;

  return (
    <group position={[x, 0, z]}>
      <mesh
        position={[0, height / 2, 0]}
        material={built.list}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[width, height, depth]} />
      </mesh>

      {/* Shopfront window + awning on the avenue side */}
      <mesh
        position={[f * (width / 2 + 0.03), 0.95, 0]}
        rotation={[0, f * (Math.PI / 2), 0]}
      >
        <planeGeometry args={[depth * 0.8, 1.5]} />
        <meshBasicMaterial map={shopTexture} toneMapped={false} />
      </mesh>
      <mesh position={[f * (width / 2 + 0.25), 2.05, 0]}>
        <boxGeometry args={[0.5, 0.12, depth * 0.85]} />
        <meshStandardMaterial color="#3a0f2a" roughness={0.7} />
      </mesh>
      <Glow
        position={[f * (width / 2 + 0.6), 1.0, 0]}
        color="#ff9a4d"
        size={3.4}
        opacity={0.5}
      />

      {/* Paper lanterns beside the door */}
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[f * (width / 2 + 0.2), 1.65, s * depth * 0.38]}
          scale={[1, 1.35, 1]}
        >
          <sphereGeometry args={[0.13, 10, 8]} />
          <meshBasicMaterial color="#ff4a2e" toneMapped={false} />
        </mesh>
      ))}

      {/* Vertical blade sign (readable from both directions along the street) */}
      {signTex && (
        <group position={[signX, signY, signZ]}>
          <mesh position={[0, 0, 0.01]}>
            <planeGeometry args={[0.78, signH]} />
            <meshBasicMaterial map={signTex} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, -0.01]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.78, signH]} />
            <meshBasicMaterial map={signTex} toneMapped={false} />
          </mesh>
          <Glow
            position={[0, 0, 0]}
            color={signColor}
            size={signH * 1.9}
            opacity={0.45}
          />
        </group>
      )}

      {style === 1 && (
        <>
          <mesh position={[0, height + 0.35, 0]}>
            <boxGeometry args={[width * 0.45, 0.7, depth * 0.45]} />
            <meshStandardMaterial color="#263e61" metalness={0.8} />
          </mesh>
          <Glow
            position={[0, height + 0.9, 0]}
            color="#ff2a2a"
            size={1.4}
            dayKeep={0.3}
          />
        </>
      )}

      {style === 2 && (
        <mesh position={[0, height + 0.08, 0]}>
          <cylinderGeometry args={[width * 0.18, width * 0.35, 0.7, 5]} />
          <meshBasicMaterial color="#48eaff" toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export function Road({ z }: { z: number }) {
  return (
    <group position={[0, 0, z]}>
      <Slab
        position={[0, 0.025, 0]}
        size={[38, 0.06, 4.2]}
        night="#1f2744"
        day="#4a5060"
        roughness={0.4}
        metalness={0.2}
      />

      {Array.from({ length: 13 }).map((_, i) => (
        <mesh key={i} position={[-17 + i * 2.8, 0.065, 0]}>
          <boxGeometry args={[1.25, 0.018, 0.075]} />
          <meshBasicMaterial color="#d2d9e5" />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Street furniture                                                   */
/* ------------------------------------------------------------------ */
export function Streetlight({
  x,
  z,
  color,
}: {
  x: number;
  z: number;
  color: string;
}) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.7, 0]}>
        <cylinderGeometry args={[0.045, 0.075, 3.4, 8]} />
        <meshStandardMaterial color="#52677e" metalness={0.8} />
      </mesh>

      <mesh position={[0.28, 3.35, 0]}>
        <boxGeometry args={[0.7, 0.1, 0.16]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>

      <Glow position={[0.28, 3.3, 0]} color={color} size={2.6} opacity={0.8} />
    </group>
  );
}

export function VendingMachine({
  x,
  z,
  color,
}: {
  x: number;
  z: number;
  color: string;
}) {
  const f = x < 0 ? 1 : -1;
  return (
    <group position={[x, 0, z]} rotation={[0, f * (Math.PI / 2), 0]}>
      <mesh position={[0, 0.58, 0]}>
        <boxGeometry args={[0.55, 1.15, 0.45]} />
        <meshStandardMaterial color="#1a2236" roughness={0.5} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.7, 0.231]}>
        <planeGeometry args={[0.45, 0.7]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.2, 0.231]}>
        <planeGeometry args={[0.45, 0.14]} />
        <meshBasicMaterial color="#0b0f1a" />
      </mesh>
      <Glow position={[0, 0.7, 0.5]} color={color} size={2.2} opacity={0.55} />
    </group>
  );
}

export function Tree({
  x,
  z,
  sakura = false,
}: {
  x: number;
  z: number;
  sakura?: boolean;
}) {
  const leaf = sakura ? "#f09abf" : "#1d8a6a";
  const emissive = sakura ? "#5a1632" : "#041a12";
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.65, 0]}>
        <cylinderGeometry args={[0.12, 0.17, 1.3, 7]} />
        <meshStandardMaterial color="#755039" />
      </mesh>

      <mesh position={[0, 1.7, 0]}>
        <icosahedronGeometry args={[sakura ? 0.8 : 0.8, 1]} />
        <meshStandardMaterial
          color={leaf}
          emissive={emissive}
          emissiveIntensity={sakura ? 0.25 : 0.3}
          roughness={0.9}
        />
      </mesh>
      <mesh position={[0.45, 1.4, 0.2]}>
        <icosahedronGeometry args={[0.5, 1]} />
        <meshStandardMaterial
          color={leaf}
          emissive={emissive}
          emissiveIntensity={sakura ? 0.25 : 0.3}
          roughness={0.9}
        />
      </mesh>
      <mesh position={[-0.4, 1.5, -0.2]}>
        <icosahedronGeometry args={[0.45, 1]} />
        <meshStandardMaterial
          color={leaf}
          emissive={emissive}
          emissiveIntensity={sakura ? 0.25 : 0.3}
          roughness={0.9}
        />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Torii gate: traditional landmark at the end of the avenue          */
/* ------------------------------------------------------------------ */
export function Torii({ z, scale = 1 }: { z: number; scale?: number }) {
  const red = "#c8271d";
  return (
    <group position={[0, 0, z]} scale={scale}>
      {[-3.4, 3.4].map((px) => (
        <mesh key={px} position={[px, 2.7, 0]}>
          <cylinderGeometry args={[0.2, 0.27, 5.4, 12]} />
          <meshStandardMaterial
            color={red}
            emissive="#4a0a06"
            emissiveIntensity={0.6}
            roughness={0.6}
          />
        </mesh>
      ))}

      <mesh position={[0, 4.3, 0]}>
        <boxGeometry args={[8.0, 0.22, 0.32]} />
        <meshStandardMaterial color={red} emissive="#4a0a06" emissiveIntensity={0.6} />
      </mesh>
      <mesh position={[0, 5.3, 0]}>
        <boxGeometry args={[8.6, 0.2, 0.5]} />
        <meshStandardMaterial color={red} emissive="#4a0a06" emissiveIntensity={0.6} />
      </mesh>
      <mesh position={[0, 5.55, 0]}>
        <boxGeometry args={[9.4, 0.38, 0.62]} />
        <meshStandardMaterial color="#12090b" roughness={0.6} />
      </mesh>

      {[-1.6, 1.6].map((lx) => (
        <mesh key={lx} position={[lx, 3.7, 0]} scale={[1, 1.4, 1]}>
          <sphereGeometry args={[0.22, 12, 10]} />
          <meshBasicMaterial color="#ff4a2e" toneMapped={false} />
        </mesh>
      ))}

      <Glow position={[0, 3.6, 0.4]} color="#ff4a2e" size={10} opacity={0.35} />
    </group>
  );
}

