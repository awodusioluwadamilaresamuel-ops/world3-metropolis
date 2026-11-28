import * as THREE from "three";

/* ------------------------------------------------------------------ */
/*  Game phases + shared state                                         */
/* ------------------------------------------------------------------ */
export type Phase = "intro" | "select" | "playing";

/** Day/night blend: 0 = night, 1 = day. Animated by DayNightController. */
export const dayState = { t: 0 };

export const SKY = {
  night: {
    top: "#0a1030",
    mid: "#2a1660",
    horizon: "#7a3a9a",
    fog: "#3a2068",
    hemiSky: "#8a96ff",
    hemiGround: "#3a1a44",
    hemiI: 1.15,
    ambI: 0.45,
    dirColor: "#9fb4ff",
    dirI: 1.4,
  },
  day: {
    top: "#3d8fe8",
    mid: "#8cc8fa",
    horizon: "#ffe6c8",
    fog: "#c4dcf0",
    hemiSky: "#cfe8ff",
    hemiGround: "#8a8f9c",
    hemiI: 1.2,
    ambI: 0.5,
    dirColor: "#fff0d2",
    dirI: 2.6,
  },
};

/* ------------------------------------------------------------------ */
/*  Characters (all share player.glb for now; tint = placeholder look) */
/* ------------------------------------------------------------------ */
export type CharacterDef = {
  id: string;
  name: string;
  role: string;
  tint: string; // multiplied into the model's texture
  glow: string; // soft emissive accent
};

export const CHARACTERS: CharacterDef[] = [
  { id: "dray", name: "Dray", role: "Street Runner", tint: "#ffffff", glow: "#53eaff" },
  { id: "ren", name: "Ren", role: "Night Courier", tint: "#8fb8ff", glow: "#4f7dff" },
  { id: "mika", name: "Mika", role: "Neon Idol", tint: "#ffb0d6", glow: "#ff5fb0" },
  { id: "yuki", name: "Yuki", role: "Shrine Keeper", tint: "#c4ffd6", glow: "#5affb0" },
];

export const NPC_TINTS = ["#ffd9a0", "#d6b3ff", "#9fe0ff", "#ffb3a0", "#b8ffcf", "#ffffff"];

/* ------------------------------------------------------------------ */
/*  City layout (shared by rendering and collision)                    */
/* ------------------------------------------------------------------ */
export const NEON = ["#ff3d9a", "#3de8ff", "#ffd23d", "#9b6bff", "#ff6b3d"];

export type BuildingData = {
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

export const BUILDINGS: BuildingData[] = [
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

export const VENDING = [
  { x: -5.35, z: -12, c: "#7df9ff" },
  { x: 5.35, z: -1.5, c: "#ff8ad0" },
  { x: -5.35, z: 9, c: "#ffd86a" },
  { x: 5.35, z: 19, c: "#7df9ff" },
];

export const TREES = [-1, 1].flatMap((side) =>
  [-16, -5, 6, 17].map((z, i) => ({
    x: side * 5.2,
    z,
    sakura: (i + (side > 0 ? 1 : 0)) % 2 === 0,
  }))
);

export const TORII_Z = -21.5;

/* ------------------------------------------------------------------ */
/*  Collision (2D boxes with a height; circles resolved against them)  */
/* ------------------------------------------------------------------ */
type Box = { x: number; z: number; hw: number; hd: number; h: number };

export const COLLIDERS: Box[] = [
  ...BUILDINGS.map((b) => ({
    x: b.x,
    z: b.z,
    hw: b.width / 2,
    hd: b.depth / 2,
    h: b.height,
  })),
  { x: -3.4, z: TORII_Z, hw: 0.3, hd: 0.3, h: 6 },
  { x: 3.4, z: TORII_Z, hw: 0.3, hd: 0.3, h: 6 },
  ...VENDING.map((v) => ({ x: v.x, z: v.z, hw: 0.35, hd: 0.35, h: 1.2 })),
  ...TREES.map((t) => ({ x: t.x, z: t.z, hw: 0.25, hd: 0.25, h: 2.6 })),
];

/** Push a circle (radius) at pos out of every box it overlaps. Mutates pos. */
export function resolveCollisions(
  pos: THREE.Vector3,
  radius: number,
  y = 0
) {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of COLLIDERS) {
      if (y >= b.h) continue;

      const cx = Math.max(b.x - b.hw, Math.min(pos.x, b.x + b.hw));
      const cz = Math.max(b.z - b.hd, Math.min(pos.z, b.z + b.hd));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;

      if (d2 >= radius * radius) continue;

      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = (radius - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
      } else {
        // Centre is inside the box: leave through the nearest face.
        const left = pos.x - (b.x - b.hw);
        const right = b.x + b.hw - pos.x;
        const back = pos.z - (b.z - b.hd);
        const front = b.z + b.hd - pos.z;
        const m = Math.min(left, right, back, front);
        if (m === left) pos.x = b.x - b.hw - radius;
        else if (m === right) pos.x = b.x + b.hw + radius;
        else if (m === back) pos.z = b.z - b.hd - radius;
        else pos.z = b.z + b.hd + radius;
      }
    }
  }
}

const _probe = new THREE.Vector3();

function pointInBoxes(p: THREE.Vector3, pad: number) {
  for (const b of COLLIDERS) {
    if (
      p.y < b.h + 0.2 &&
      Math.abs(p.x - b.x) < b.hw + pad &&
      Math.abs(p.z - b.z) < b.hd + pad
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Walk from `from` (player's head) toward `to` (wanted camera spot) and stop
 * before the first obstacle, so the camera never ends up inside a building.
 */
export function clipCameraLine(
  from: THREE.Vector3,
  to: THREE.Vector3,
  out: THREE.Vector3,
  pad = 0.45
) {
  const steps = 18;
  let lastFree = 0;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    _probe.lerpVectors(from, to, t);
    if (pointInBoxes(_probe, pad)) break;
    lastFree = t;
  }

  return out.lerpVectors(from, to, Math.max(lastFree, 0.12));
}
