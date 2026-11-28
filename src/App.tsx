import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Player from "./Player";
import GameControls from "./GameControls";
import Pedestrian from "./Pedestrian";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Stars, Text } from "@react-three/drei";
import * as THREE from "three";

/* ------------------------------------------------------------------ */
/*  Palette (single place to tune the look; day/night will drive this) */
/* ------------------------------------------------------------------ */
const PALETTE = {
  fogColor: "#2a1650",
  skyTop: "#050816",
  skyMid: "#150d38",
  skyHorizon: "#4a2272",
  hemiSky: "#7a86ff",
  hemiGround: "#2a1030",
  moonLight: "#8fa8ff",
};

const NEON = ["#ff3d9a", "#3de8ff", "#ffd23d", "#9b6bff", "#ff6b3d"];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/*  Cached procedural textures (no assets, no network)                 */
/* ------------------------------------------------------------------ */
let glowCache: THREE.CanvasTexture | null = null;
function getGlowTexture() {
  if (glowCache) return glowCache;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.45)");
  g.addColorStop(0.6, "rgba(255,255,255,0.1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowCache = new THREE.CanvasTexture(canvas);
  glowCache.colorSpace = THREE.SRGBColorSpace;
  return glowCache;
}

const windowCache = new Map<number, THREE.CanvasTexture>();
function getWindowTexture(variant: number) {
  const cached = windowCache.get(variant);
  if (cached) return cached;

  const cols = 4;
  const rows = 6;
  const cell = 32;
  const canvas = document.createElement("canvas");
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rng = mulberry32(100 + variant * 17);
  const lit = ["#ffcf7a", "#ffe9b0", "#7fe4ff", "#ff9ad5", "#ffd9a0"];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rng() < 0.42) {
        ctx.fillStyle = lit[Math.floor(rng() * lit.length)];
        ctx.globalAlpha = 0.6 + rng() * 0.4;
        ctx.fillRect(c * cell + 5, r * cell + 6, cell - 10, cell - 12);
      }
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  windowCache.set(variant, tex);
  return tex;
}

const signCache = new Map<string, THREE.CanvasTexture>();
function getSignTexture(text: string, color: string) {
  const key = text + color;
  const cached = signCache.get(key);
  if (cached) return cached;

  const chars = Array.from(text);
  const step = 104;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = chars.length * step + 36;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0b0714";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.font =
    'bold 78px "Noto Sans JP","Hiragino Sans","Yu Gothic","Noto Sans CJK JP",sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  chars.forEach((ch, i) => {
    ctx.fillText(ch, 64, 18 + i * step + step / 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  signCache.set(key, tex);
  return tex;
}

/* ------------------------------------------------------------------ */
/*  Small reusable glow pieces (fake bloom, zero dependencies)         */
/* ------------------------------------------------------------------ */
function Glow({
  position,
  color,
  size,
  opacity = 0.9,
}: {
  position: [number, number, number];
  color: string;
  size: number;
  opacity?: number;
}) {
  const map = useMemo(() => getGlowTexture(), []);
  return (
    <sprite position={position} scale={[size, size, 1]}>
      <spriteMaterial
        map={map}
        color={color}
        transparent
        opacity={opacity}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </sprite>
  );
}

function LightPool({
  x,
  z,
  color,
  size = 6,
  opacity = 0.5,
}: {
  x: number;
  z: number;
  color: string;
  size?: number;
  opacity?: number;
}) {
  const map = useMemo(() => getGlowTexture(), []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.14, z]}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial
        map={map}
        color={color}
        transparent
        opacity={opacity}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/*  Sky: gradient dome + moon, follows the camera                      */
/* ------------------------------------------------------------------ */
function SkyDome() {
  const group = useRef<THREE.Group>(null);
  const { camera } = useThree();

  const uniforms = useMemo(
    () => ({
      topColor: { value: new THREE.Color(PALETTE.skyTop) },
      midColor: { value: new THREE.Color(PALETTE.skyMid) },
      horizonColor: { value: new THREE.Color(PALETTE.skyHorizon) },
    }),
    []
  );

  useFrame(() => {
    group.current?.position.copy(camera.position);
  });

  return (
    <group ref={group}>
      <mesh renderOrder={-10}>
        <sphereGeometry args={[180, 32, 20]} />
        <shaderMaterial
          side={THREE.BackSide}
          depthWrite={false}
          fog={false}
          uniforms={uniforms}
          vertexShader={`
            varying vec3 vPos;
            void main() {
              vPos = position;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={`
            varying vec3 vPos;
            uniform vec3 topColor;
            uniform vec3 midColor;
            uniform vec3 horizonColor;
            void main() {
              float h = normalize(vPos).y;
              vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
              col = mix(col, topColor, smoothstep(0.25, 0.8, h));
              col = mix(col, vec3(0.02, 0.02, 0.05), smoothstep(0.0, -0.25, h));
              gl_FragColor = vec4(col, 1.0);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }
          `}
        />
      </mesh>

      <mesh position={[-70, 60, -110]}>
        <sphereGeometry args={[4, 24, 16]} />
        <meshBasicMaterial color="#e6ebff" fog={false} toneMapped={false} />
      </mesh>
      <Glow position={[-70, 60, -110]} color="#7e8cff" size={46} opacity={0.7} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Distant skyline (one instanced draw call)                          */
/* ------------------------------------------------------------------ */
function Skyline() {
  const ref = useRef<THREE.InstancedMesh>(null);

  const towers = useMemo(() => {
    const rng = mulberry32(7);
    const list: { x: number; z: number; w: number; d: number; h: number }[] =
      [];
    while (list.length < 64) {
      const angle = rng() * Math.PI * 2;
      const r = 30 + rng() * 34;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      if (Math.max(Math.abs(x), Math.abs(z)) < 28) continue;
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
    const tones = ["#0d1230", "#120e2e", "#0a1630", "#161033"];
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

  return (
    <>
      <instancedMesh
        ref={ref}
        args={[undefined, undefined, towers.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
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
          />
        ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Buildings: window texture + shopfront + blade sign + lanterns      */
/* ------------------------------------------------------------------ */
type BuildingProps = {
  x: number;
  z: number;
  height: number;
  width: number;
  depth: number;
  color: string;
  style: number;
  sign?: string;
  signColor?: string;
};

function Building({
  x,
  z,
  height,
  width,
  depth,
  color,
  style,
  sign,
  signColor = "#ff3d9a",
}: BuildingProps) {
  // +1 when the avenue is on the +x side of this building, -1 otherwise.
  const f = x < 0 ? 1 : -1;

  const materials = useMemo(() => {
    const base = getWindowTexture(style);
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
    return [sideX, sideX, roof, roof, sideZ, sideZ];
  }, [color, depth, width, height, style]);

  const signTex = useMemo(
    () => (sign ? getSignTexture(sign, signColor) : null),
    [sign, signColor]
  );

  const signH = sign ? Array.from(sign).length * 0.82 + 0.3 : 0;
  const signY = Math.min(height - signH / 2 - 0.4, 3.6 + (Math.abs(x) % 3) * 0.9);
  const signX = f * (width / 2 + 0.28);
  const signZ = depth / 2 - 0.22;

  return (
    <group position={[x, 0, z]}>
      <mesh
        position={[0, height / 2, 0]}
        material={materials}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[width, height, depth]} />
      </mesh>

      {/* Shopfront glow + awning on the avenue side */}
      <mesh
        position={[f * (width / 2 + 0.03), 0.95, 0]}
        rotation={[0, f * (Math.PI / 2), 0]}
      >
        <planeGeometry args={[depth * 0.8, 1.5]} />
        <meshBasicMaterial color="#ffb35c" toneMapped={false} />
      </mesh>
      <mesh position={[f * (width / 2 + 0.25), 2.05, 0]}>
        <boxGeometry args={[0.5, 0.12, depth * 0.85]} />
        <meshStandardMaterial color="#3a0f2a" roughness={0.7} />
      </mesh>
      <Glow
        position={[f * (width / 2 + 0.6), 1.0, 0]}
        color="#ff9a4d"
        size={3.4}
        opacity={0.55}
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
          <Glow position={[0, 0, 0]} color={signColor} size={signH * 1.9} opacity={0.45} />
        </group>
      )}

      {style === 1 && (
        <>
          <mesh position={[0, height + 0.35, 0]}>
            <boxGeometry args={[width * 0.45, 0.7, depth * 0.45]} />
            <meshStandardMaterial color="#263e61" metalness={0.8} />
          </mesh>
          <Glow position={[0, height + 0.9, 0]} color="#ff2a2a" size={1.4} />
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

function Road({ z }: { z: number }) {
  return (
    <group position={[0, 0, z]}>
      <mesh position={[0, 0.025, 0]}>
        <boxGeometry args={[38, 0.06, 4.2]} />
        <meshStandardMaterial color="#151a2b" roughness={0.4} metalness={0.2} />
      </mesh>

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
function Streetlight({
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

function VendingMachine({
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

function Tree({
  x,
  z,
  sakura = false,
}: {
  x: number;
  z: number;
  sakura?: boolean;
}) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.65, 0]}>
        <cylinderGeometry args={[0.12, 0.17, 1.3, 7]} />
        <meshStandardMaterial color="#755039" />
      </mesh>

      <mesh position={[0, 1.65, 0]}>
        <icosahedronGeometry args={[sakura ? 0.95 : 0.8, 1]} />
        <meshStandardMaterial
          color={sakura ? "#f09abf" : "#176f64"}
          emissive={sakura ? "#5a1632" : "#000000"}
          emissiveIntensity={sakura ? 0.6 : 0}
          roughness={0.9}
        />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Torii gate: traditional landmark at the end of the avenue          */
/* ------------------------------------------------------------------ */
function Torii({ z }: { z: number }) {
  const red = "#c8271d";
  return (
    <group position={[0, 0, z]}>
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
      <pointLight
        position={[0, 3.2, 2]}
        color="#ff5a3c"
        intensity={10}
        distance={14}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  City                                                               */
/* ------------------------------------------------------------------ */
function City() {
  const buildings: BuildingProps[] = [
    { x: -7, z: -15, height: 9, width: 2.5, depth: 2.7, color: "#142d49", style: 0, sign: "拉麺", signColor: NEON[0] },
    { x: -12, z: -6, height: 13, width: 3, depth: 3, color: "#1b3152", style: 1, sign: "居酒屋", signColor: NEON[1] },
    { x: -7, z: 5, height: 7, width: 2.5, depth: 2.7, color: "#173e52", style: 2, sign: "薬局", signColor: NEON[2] },
    { x: -12, z: 15, height: 11, width: 3, depth: 3, color: "#182747", style: 0, sign: "寿司", signColor: NEON[3] },
    { x: 7, z: -15, height: 12, width: 2.8, depth: 3, color: "#182b4c", style: 2, sign: "焼肉", signColor: NEON[4] },
    { x: 12, z: -6, height: 8, width: 3, depth: 3, color: "#123b50", style: 0, sign: "喫茶", signColor: NEON[2] },
    { x: 7, z: 5, height: 14, width: 2.7, depth: 2.8, color: "#20294d", style: 1, sign: "酒場", signColor: NEON[0] },
    { x: 12, z: 15, height: 9, width: 3, depth: 3, color: "#172f49", style: 2, sign: "旅館", signColor: NEON[1] },
    { x: -17, z: -3, height: 6, width: 2.5, depth: 3, color: "#182c45", style: 0 },
    { x: 17, z: 7, height: 7, width: 2.5, depth: 3, color: "#17354b", style: 1 },
  ];

  return (
    <>
      {/* City ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.12, 0]}>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color="#0a0a1a" roughness={0.95} />
      </mesh>

      {/* Central avenue */}
      <mesh position={[0, 0.02, 0]}>
        <boxGeometry args={[5.4, 0.08, 48]} />
        <meshStandardMaterial color="#151a2b" roughness={0.35} metalness={0.2} />
      </mesh>

      {/* Avenue lane markings */}
      {Array.from({ length: 20 }).map((_, i) => (
        <mesh key={i} position={[0, 0.075, -23 + i * 2.4]}>
          <boxGeometry args={[0.09, 0.02, 1.05]} />
          <meshBasicMaterial color="#ffd36a" />
        </mesh>
      ))}

      {/* Sidewalks */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 3.5, 0.04, 0]}>
          <boxGeometry args={[1.3, 0.18, 48]} />
          <meshStandardMaterial color="#39495b" roughness={0.9} />
        </mesh>
      ))}

      {/* Intersecting roads */}
      <Road z={-10} />
      <Road z={10} />

      {/* Buildings */}
      {buildings.map((building, i) => (
        <Building key={i} {...building} />
      ))}

      {/* Distant skyline */}
      <Skyline />

      {/* Landmark at the end of the avenue */}
      <Torii z={-21.5} />

      {/* City pedestrians */}
      <Pedestrian x={-3.5} z={-18} speed={1.1} direction={1} color="#ff8a65" />
      <Pedestrian x={3.5} z={-10} speed={0.9} direction={1} color="#5b9cff" />
      <Pedestrian x={-3.5} z={0} speed={1.0} direction={-1} color="#d58cff" />
      <Pedestrian x={3.5} z={12} speed={1.2} direction={-1} color="#f3c969" />
      <Pedestrian x={-3.5} z={19} speed={0.85} direction={1} color="#64d6a5" />
      <Pedestrian x={3.5} z={-3} speed={1.05} direction={-1} color="#e98bba" />

      {/* Streetlights (emissive + glow; no real lights, so it stays fast on phones) */}
      {[-1, 1].flatMap((side) =>
        [-18, -9, 0, 9, 18].map((z, i) => {
          const color = (i + (side > 0 ? 1 : 0)) % 2 === 0 ? "#57edff" : "#ff5fb0";
          return (
            <group key={`${side}-${z}`}>
              <Streetlight x={side * 4.15} z={z} color={color} />
              <LightPool x={side * 3.4} z={z} color={color} />
            </group>
          );
        })
      )}

      {/* Vending machines */}
      {[
        { x: -5.35, z: -12, c: "#7df9ff" },
        { x: 5.35, z: -1.5, c: "#ff8ad0" },
        { x: -5.35, z: 9, c: "#ffd86a" },
        { x: 5.35, z: 19, c: "#7df9ff" },
      ].map((v) => (
        <VendingMachine key={`${v.x}-${v.z}`} x={v.x} z={v.z} color={v.c} />
      ))}

      {/* Green spaces (every other tree is a cherry blossom) */}
      {[-1, 1].flatMap((side) =>
        [-16, -5, 6, 17].map((z, i) => (
          <Tree
            key={`${side}-${z}`}
            x={side * 5.2}
            z={z}
            sakura={(i + (side > 0 ? 1 : 0)) % 2 === 0}
          />
        ))
      )}

      {/* City landmark */}
      <Float speed={1} floatIntensity={0.2}>
        <Text
          position={[0, 7, -1]}
          fontSize={0.55}
          color="#53eaff"
          anchorX="center"
          outlineWidth={0.015}
          outlineColor="#071425"
        >
          WORLD³
        </Text>
        <Glow position={[0, 7, -1.2]} color="#33d6ff" size={6} opacity={0.35} />
      </Float>

      <Stars radius={90} depth={45} count={800} factor={3} fade />
    </>
  );
}

export default function App() {
  const joystick = useRef({ x: 0, y: 0 });
  const cameraLook = useRef({ yaw: 0.685, pitch: 0.34 });

  const [cameraMode, setCameraMode] = useState<"third" | "first">("third");
  const [hasEntered, setHasEntered] = useState(false);

  // Called from the Enter tap (a user gesture): hide browser bars and
  // lock to landscape where the browser allows it. Fails silently elsewhere.
  const enterImmersive = () => {
    const root = document.documentElement;
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };

    const goFullscreen = root.requestFullscreen
      ? root.requestFullscreen()
      : Promise.resolve();

    goFullscreen
      .then(() => orientation.lock?.("landscape"))
      .catch(() => {});
  };

  const toggleCamera = () => {
    setCameraMode((current) =>
      current === "third" ? "first" : "third"
    );
  };

  return (
    <main className="world">
      <div className="scene">
        <Canvas
          camera={{ position: [18, 15, 22], fov: 48 }}
          dpr={[1, 1.5]}
          gl={{ antialias: true, powerPreference: "high-performance" }}
        >
          <color attach="background" args={[PALETTE.fogColor]} />
          <fog attach="fog" args={[PALETTE.fogColor, 20, 85]} />

          <SkyDome />
          <hemisphereLight
            args={[PALETTE.hemiSky, PALETTE.hemiGround, 0.75]}
          />
          <ambientLight intensity={0.22} />
          <directionalLight
            position={[-20, 30, -25]}
            color={PALETTE.moonLight}
            intensity={0.9}
          />

          <City />

          <Player
  cameraMode={cameraMode}
  joystick={joystick}
  cameraLook={cameraLook}
/>
        </Canvas>
      </div>

      {!hasEntered && (
        <section className="intro-screen">
          <div className="intro-content">
            <p className="intro-kicker">A WORLD WITHOUT LIMITS</p>

            <h1 className="intro-title">
              WORLD<span>³</span>
            </h1>

            <p className="intro-copy">
              A city waiting to be lived in.
              <br />
              Your story starts here.
            </p>

            <button
              className="intro-enter"
              onClick={() => {
                enterImmersive();
                setHasEntered(true);
              }}
            >
              ENTER THE CITY <span>↗</span>
            </button>
          </div>

          <div className="intro-footer">
            NEON METROPOLIS
            <span>AN OPEN WORLD EXPERIENCE</span>
          </div>
        </section>
      )}

      {hasEntered && (
        <GameControls
  joystick={joystick}
  cameraLook={cameraLook}
  cameraMode={cameraMode}
  onToggleCamera={toggleCamera}
/>
      )}
    </main>
  );
}
