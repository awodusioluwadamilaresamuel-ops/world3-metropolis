import { useLayoutEffect, useMemo, useRef, useState } from "react";
import Player from "./Player";
import GameControls from "./GameControls";
import Pedestrian from "./Pedestrian";
import { IntroScreen, SelectScreen } from "./Screens";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Float, Stars, Text } from "@react-three/drei";
import * as THREE from "three";
import {
  BUILDINGS,
  CHARACTERS,
  NPC_TINTS,
  SKY,
  TORII_Z,
  TREES,
  VENDING,
  dayState,
} from "./world";
import type { BuildingData, Phase } from "./world";

const lerp = THREE.MathUtils.lerp;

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

let shopCache: THREE.CanvasTexture | null = null;
function getShopTexture() {
  if (shopCache) return shopCache;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;

  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#ffe2b0");
  g.addColorStop(1, "#ff9a4d");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);

  // Counter band, mullions and frame so it reads as a shop window.
  ctx.fillStyle = "#3a1a2a";
  ctx.fillRect(0, 98, 256, 30);
  ctx.fillStyle = "#2a1224";
  ctx.fillRect(84, 0, 6, 100);
  ctx.fillRect(168, 0, 6, 100);
  ctx.strokeStyle = "#1a0d18";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 118);

  shopCache = new THREE.CanvasTexture(canvas);
  shopCache.colorSpace = THREE.SRGBColorSpace;
  return shopCache;
}

/* ------------------------------------------------------------------ */
/*  Glow pieces (fake bloom); they fade out in daylight                */
/* ------------------------------------------------------------------ */
function Glow({
  position,
  color,
  size,
  opacity = 0.9,
  dayKeep = 0.08,
}: {
  position: [number, number, number];
  color: string;
  size: number;
  opacity?: number;
  dayKeep?: number;
}) {
  const map = useMemo(() => getGlowTexture(), []);
  const material = useRef<THREE.SpriteMaterial>(null);

  useFrame(() => {
    if (material.current) {
      material.current.opacity = opacity * lerp(1, dayKeep, dayState.t);
    }
  });

  return (
    <sprite position={position} scale={[size, size, 1]}>
      <spriteMaterial
        ref={material}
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
  opacity = 0.55,
}: {
  x: number;
  z: number;
  color: string;
  size?: number;
  opacity?: number;
}) {
  const map = useMemo(() => getGlowTexture(), []);
  const material = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    if (material.current) {
      material.current.opacity = opacity * lerp(1, 0, dayState.t);
    }
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.14, z]}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial
        ref={material}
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

/** Standard slab whose colour blends between night and day. */
function Slab({
  position,
  size,
  night,
  day,
  roughness = 0.85,
  metalness = 0,
}: {
  position: [number, number, number];
  size: [number, number, number];
  night: string;
  day: string;
  roughness?: number;
  metalness?: number;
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
      <boxGeometry args={size} />
      <meshStandardMaterial
        ref={material}
        color={night}
        roughness={roughness}
        metalness={metalness}
      />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/*  Day / night controller + sky                                       */
/* ------------------------------------------------------------------ */
const _mix = new THREE.Color();
function mixColor(out: THREE.Color, a: string, b: string, t: number) {
  out.set(a);
  return out.lerp(_mix.set(b), t);
}

function DayNightController({ target }: { target: number }) {
  const { scene } = useThree();
  const hemi = useRef<THREE.HemisphereLight>(null);
  const amb = useRef<THREE.AmbientLight>(null);
  const dir = useRef<THREE.DirectionalLight>(null);
  const tmp = useMemo(() => new THREE.Color(), []);
  const tmp2 = useMemo(() => new THREE.Color(), []);

  useFrame((_, delta) => {
    dayState.t += (target - dayState.t) * (1 - Math.exp(-1.4 * delta));
    if (Math.abs(target - dayState.t) < 0.002) dayState.t = target;
    const t = dayState.t;
    const n = SKY.night;
    const d = SKY.day;

    if (scene.fog instanceof THREE.Fog) {
      mixColor(scene.fog.color, n.fog, d.fog, t);
      scene.fog.near = lerp(20, 35, t);
      scene.fog.far = lerp(85, 140, t);
    }
    if (scene.background instanceof THREE.Color) {
      mixColor(scene.background, n.fog, d.fog, t);
    }

    if (hemi.current) {
      hemi.current.color.copy(mixColor(tmp, n.hemiSky, d.hemiSky, t));
      hemi.current.groundColor.copy(
        mixColor(tmp2, n.hemiGround, d.hemiGround, t)
      );
      hemi.current.intensity = lerp(n.hemiI, d.hemiI, t);
    }
    if (amb.current) amb.current.intensity = lerp(n.ambI, d.ambI, t);
    if (dir.current) {
      dir.current.color.copy(mixColor(tmp, n.dirColor, d.dirColor, t));
      dir.current.intensity = lerp(n.dirI, d.dirI, t);
      dir.current.position.set(lerp(-20, 30, t), lerp(30, 45, t), lerp(-25, -40, t));
    }
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={[SKY.night.hemiSky, SKY.night.hemiGround, 1]} />
      <ambientLight ref={amb} intensity={0.45} />
      <directionalLight ref={dir} position={[-20, 30, -25]} intensity={1.4} />
    </>
  );
}

function StarsLayer() {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    if (group.current) group.current.visible = dayState.t < 0.5;
  });
  return (
    <group ref={group}>
      <Stars radius={90} depth={45} count={800} factor={3} fade />
    </group>
  );
}

function SkyDome() {
  const group = useRef<THREE.Group>(null);
  const moon = useRef<THREE.Group>(null);
  const sun = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const tmp = useMemo(() => new THREE.Color(), []);

  const uniforms = useMemo(
    () => ({
      topColor: { value: new THREE.Color(SKY.night.top) },
      midColor: { value: new THREE.Color(SKY.night.mid) },
      horizonColor: { value: new THREE.Color(SKY.night.horizon) },
    }),
    []
  );

  useFrame(() => {
    group.current?.position.copy(camera.position);
    const t = dayState.t;
    uniforms.topColor.value.set(SKY.night.top).lerp(tmp.set(SKY.day.top), t);
    uniforms.midColor.value.set(SKY.night.mid).lerp(tmp.set(SKY.day.mid), t);
    uniforms.horizonColor.value
      .set(SKY.night.horizon)
      .lerp(tmp.set(SKY.day.horizon), t);
    if (moon.current) moon.current.visible = t < 0.5;
    if (sun.current) sun.current.visible = t >= 0.5;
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
              col = mix(col, horizonColor * 0.25, smoothstep(0.0, -0.25, h));
              gl_FragColor = vec4(col, 1.0);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }
          `}
        />
      </mesh>

      <group ref={moon} position={[-70, 60, -110]}>
        <mesh>
          <sphereGeometry args={[4, 24, 16]} />
          <meshBasicMaterial color="#e6ebff" fog={false} toneMapped={false} />
        </mesh>
        <Glow position={[0, 0, 0]} color="#7e8cff" size={46} opacity={0.7} dayKeep={0} />
      </group>

      <group ref={sun} position={[60, 70, -100]} visible={false}>
        <mesh>
          <sphereGeometry args={[5, 24, 16]} />
          <meshBasicMaterial color="#fff6d0" fog={false} toneMapped={false} />
        </mesh>
        <Glow position={[0, 0, 0]} color="#ffd9a0" size={60} opacity={0.8} dayKeep={1} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  Distant skyline (one instanced draw call)                          */
/* ------------------------------------------------------------------ */
function Skyline() {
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

function Road({ z }: { z: number }) {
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

function Road({ z }: { z: number }) {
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
    </group>
  );
}

/* ------------------------------------------------------------------ */
/*  City                                                               */
/* ------------------------------------------------------------------ */
function City({ isDay }: { isDay: boolean }) {
  return (
    <>
      {/* City ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.12, 0]}>
        <planeGeometry args={[400, 400]} />
        <GroundMaterial />
      </mesh>

      {/* Central avenue */}
      <Slab
        position={[0, 0.02, 0]}
        size={[5.4, 0.08, 48]}
        night="#1f2744"
        day="#4a5060"
        roughness={0.35}
        metalness={0.2}
      />

      {/* Avenue lane markings */}
      {Array.from({ length: 20 }).map((_, i) => (
        <mesh key={i} position={[0, 0.075, -23 + i * 2.4]}>
          <boxGeometry args={[0.09, 0.02, 1.05]} />
          <meshBasicMaterial color="#ffd36a" />
        </mesh>
      ))}

      {/* Sidewalks */}
      {[-1, 1].map((side) => (
        <Slab
          key={side}
          position={[side * 3.5, 0.04, 0]}
          size={[1.3, 0.18, 48]}
          night="#4b5d78"
          day="#a9b2bd"
          roughness={0.9}
        />
      ))}

      {/* Intersecting roads */}
      <Road z={-10} />
      <Road z={10} />

      {/* Buildings */}
      {BUILDINGS.map((building, i) => (
        <Building key={i} {...building} />
      ))}

      {/* Distant skyline */}
      <Skyline />

      {/* Landmark at the end of the avenue */}
      <Torii z={TORII_Z} />

      {/* NPCs: same rigged model as the main character */}
      <Pedestrian x={-3.5} z={-18} speed={1.1} direction={1} tint={NPC_TINTS[0]} />
      <Pedestrian x={3.5} z={-10} speed={1.0} direction={1} tint={NPC_TINTS[1]} />
      <Pedestrian x={-3.5} z={2} speed={1.2} direction={-1} tint={NPC_TINTS[2]} />
      <Pedestrian x={3.5} z={12} speed={1.1} direction={-1} tint={NPC_TINTS[3]} />
      <Pedestrian x={-3.5} z={19} speed={0.9} direction={1} tint={NPC_TINTS[4]} />
      <Pedestrian x={3.5} z={-3} speed={1.15} direction={-1} tint={NPC_TINTS[5]} />

      {/* Streetlights (emissive + glow; no real lights, so it stays fast on phones) */}
      {[-1, 1].flatMap((side) =>
        [-18, -9, 0, 9, 18].map((z, i) => {
          const color =
            (i + (side > 0 ? 1 : 0)) % 2 === 0 ? "#57edff" : "#ff5fb0";
          return (
            <group key={`${side}-${z}`}>
              <Streetlight x={side * 4.15} z={z} color={color} />
              <LightPool x={side * 3.4} z={z} color={color} />
            </group>
          );
        })
      )}

      {/* Vending machines */}
      {VENDING.map((v) => (
        <VendingMachine key={`${v.x}-${v.z}`} x={v.x} z={v.z} color={v.c} />
      ))}

      {/* Green spaces (every other tree is a cherry blossom) */}
      {TREES.map((t) => (
        <Tree key={`${t.x}-${t.z}`} x={t.x} z={t.z} sakura={t.sakura} />
      ))}

      {/* Welcome sign */}
      <Float speed={1} floatIntensity={0.2}>
        <Text
          position={[0, 7.4, -1]}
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
        <Glow
          position={[0, 7.4, -1.2]}
          color="#8f6bff"
          size={9}
          opacity={isDay ? 0.0 : 0.4}
          dayKeep={0.2}
        />
      </Float>

      <StarsLayer />
    </>
  );
}

function GroundMaterial() {
  const material = useRef<THREE.MeshStandardMaterial>(null);
  const colors = useMemo(
    () => [new THREE.Color("#12162e"), new THREE.Color("#7d8794")] as const,
    []
  );
  useFrame(() => {
    material.current?.color.lerpColors(colors[0], colors[1], dayState.t);
  });
  return <meshStandardMaterial ref={material} color="#12162e" roughness={0.95} />;
}

/* ------------------------------------------------------------------ */
/*  App                                                                */
/* ------------------------------------------------------------------ */
export default function App() {
  const joystick = useRef({ x: 0, y: 0 });
  const cameraLook = useRef({ yaw: 0.685, pitch: 0.34 });

  const [cameraMode, setCameraMode] = useState<"third" | "first">("third");
  const [phase, setPhase] = useState<Phase>("intro");
  const [characterId, setCharacterId] = useState(CHARACTERS[0].id);
  const [isDay, setIsDay] = useState(false);

  const character =
    CHARACTERS.find((c) => c.id === characterId) ?? CHARACTERS[0];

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
    setCameraMode((current) => (current === "third" ? "first" : "third"));
  };

  return (
    <main className="world">
      <div className="scene">
        <Canvas
          camera={{ position: [18, 15, 22], fov: 48 }}
          dpr={[1, 1.5]}
          gl={{ antialias: true, powerPreference: "high-performance" }}
        >
          <color attach="background" args={[SKY.night.fog]} />
          <fog attach="fog" args={[SKY.night.fog, 20, 85]} />

          <DayNightController target={isDay ? 1 : 0} />
          <SkyDome />

          <City isDay={isDay} />

          <Player
            cameraMode={cameraMode}
            joystick={joystick}
            cameraLook={cameraLook}
            phase={phase}
            character={character}
          />
        </Canvas>
      </div>

      {phase === "intro" && (
        <IntroScreen
          onEnter={() => {
            enterImmersive();
            setPhase("select");
          }}
        />
      )}

      {phase === "select" && (
        <SelectScreen
          characters={CHARACTERS}
          selectedId={characterId}
          onSelect={setCharacterId}
          isDay={isDay}
          onSetDay={setIsDay}
          onStart={() => setPhase("playing")}
          onBack={() => setPhase("intro")}
        />
      )}

      {phase === "playing" && (
        <GameControls
          joystick={joystick}
          cameraLook={cameraLook}
          cameraMode={cameraMode}
          onToggleCamera={toggleCamera}
          isDay={isDay}
          onToggleTime={() => setIsDay((d) => !d)}
        />
      )}
    </main>
  );
}
