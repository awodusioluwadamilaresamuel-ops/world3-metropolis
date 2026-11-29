import { useMemo, useRef, useSyncExternalStore } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { dayState, gameState, getVersion, mulberry32, subscribe } from "./world";

export const lerp = THREE.MathUtils.lerp;

/* ------------------------------------------------------------------ */
/*  Cached procedural textures (no assets, no network)                 */
/* ------------------------------------------------------------------ */
let glowCache: THREE.CanvasTexture | null = null;
export function getGlowTexture() {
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
export function getWindowTexture(variant: number) {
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
export function getSignTexture(text: string, color: string) {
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
export function getShopTexture() {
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
export function Glow({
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

export function LightPool({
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
export function Slab({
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


/** Re-renders the caller whenever HUD/progress state changes. */
export function useGame() {
  useSyncExternalStore(subscribe, getVersion);
  return gameState;
}
