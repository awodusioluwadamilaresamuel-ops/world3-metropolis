import * as THREE from "three";

export function mulberry32(seed: number) {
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
/*  Game phases + shared state                                         */
/* ------------------------------------------------------------------ */
export type Phase = "intro" | "select" | "playing";

/** Day/night blend: 0 = night, 1 = day. Animated by DayNightController. */
export const dayState = { t: 0 };

/** Where the player is right now (written by Player, read by HUD/world). */
export const playerPos = new THREE.Vector3();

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
/*  Characters (placeholder look until real models arrive)             */
/* ------------------------------------------------------------------ */
export type CharacterDef = {
  id: string;
  name: string;
  role: string;
  tint: string;
  glow: string;
};

export const CHARACTERS: CharacterDef[] = [
  { id: "dray", name: "Dray", role: "Street Runner", tint: "#ffffff", glow: "#53eaff" },
  { id: "ren", name: "Ren", role: "Night Courier", tint: "#8fb8ff", glow: "#4f7dff" },
  { id: "mika", name: "Mika", role: "Neon Idol", tint: "#ffb0d6", glow: "#ff5fb0" },
  { id: "yuki", name: "Yuki", role: "Shrine Keeper", tint: "#c4ffd6", glow: "#5affb0" },
];

/* ------------------------------------------------------------------ */
/*  Aokami: districts along a long route (spawn at 0,0; route runs -Z) */
/* ------------------------------------------------------------------ */
export const ROUTE = { zMax: 26, zMin: -252 };

export type District = {
  id: string;
  name: string;
  jp: string;
  zFrom: number;
  zTo: number;
};

export const DISTRICTS: District[] = [
  { id: "central", name: "Aokami Central", jp: "青神中央", zFrom: 30, zTo: -62 },
  { id: "oldtown", name: "Hinode Old Town", jp: "日の出町", zFrom: -62, zTo: -140 },
  { id: "shrine", name: "Aokami Shrine", jp: "青神神社", zFrom: -140, zTo: -205 },
  { id: "coast", name: "Aokami Coast", jp: "青神海岸", zFrom: -205, zTo: -262 },
];

export function districtAt(z: number) {
  return (
    DISTRICTS.find((d) => z <= d.zFrom && z > d.zTo) ??
    DISTRICTS[DISTRICTS.length - 1]
  );
}

export function xLimit(z: number) {
  return z < -205 ? 11 : 15;
}

/* ------------------------------------------------------------------ */
/*  Discoveries (landmarks, Echo sites, hidden places)                 */
/* ------------------------------------------------------------------ */
export type Discovery = {
  id: string;
  kind: "landmark" | "echo" | "hidden";
  name: string;
  x: number;
  z: number;
  radius: number;
  beacon: boolean;
  hint: string;
  desc: string;
};

export const DISCOVERIES: Discovery[] = [
  {
    id: "clock",
    kind: "landmark",
    name: "Aokami Clock Tower",
    x: 0,
    z: -38,
    radius: 12,
    beacon: true,
    hint: "A tall tower rises over the plaza ahead.",
    desc: "The town clock has run six minutes slow for as long as anyone can remember. Nobody has ever fixed it, and nobody seems to want to.",
  },
  {
    id: "sento",
    kind: "landmark",
    name: "Hinode Bathhouse",
    x: -9.5,
    z: -98,
    radius: 11,
    beacon: true,
    hint: "A brick chimney stands above the old town rooftops.",
    desc: "The baths closed decades ago, yet some evenings thin smoke still drifts from the chimney.",
  },
  {
    id: "echo-cinema",
    kind: "echo",
    name: "Echo: The Starlight Cinema",
    x: 9,
    z: -84,
    radius: 10,
    beacon: false,
    hint: "An empty lot in the old town feels like something is missing. Try visiting at night.",
    desc: "Only after dark does the cinema return, its marquee lit for a film that no one remembers.",
  },
  {
    id: "fox",
    kind: "hidden",
    name: "The Moss-Covered Fox",
    x: -13,
    z: -160,
    radius: 5,
    beacon: false,
    hint: "Something small and stone waits off the path, among the cedars.",
    desc: "A weathered fox statue wearing a faded red bib. Someone still leaves fresh offerings here.",
  },
  {
    id: "shrine",
    kind: "landmark",
    name: "Aokami Shrine",
    x: 0,
    z: -184,
    radius: 13,
    beacon: true,
    hint: "Follow the red gates up the hill.",
    desc: "The shrine keepers say the hall has stood here since before the town had a name.",
  },
  {
    id: "lighthouse",
    kind: "landmark",
    name: "Aokami Lighthouse",
    x: 13,
    z: -238,
    radius: 14,
    beacon: true,
    hint: "A white tower marks the end of the coast.",
    desc: "Its beam sweeps the water every night, even though no ship has been seen here for years.",
  },
];

/* ------------------------------------------------------------------ */
/*  Tiny store: HUD + progress (saved on this device)                  */
/* ------------------------------------------------------------------ */
const SAVE_KEY = "world3.discoveries.v1";

function loadFound() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set<string>();
  }
}

export const gameState = {
  districtId: DISTRICTS[0].id,
  bannerAt: 0,
  found: loadFound(),
  toast: null as null | { id: string; at: number },
};

const listeners = new Set<() => void>();
let version = 0;

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function getVersion() {
  return version;
}
function emit() {
  version++;
  listeners.forEach((listener) => listener());
}

export function setDistrict(id: string) {
  if (gameState.districtId !== id) {
    gameState.districtId = id;
    gameState.bannerAt = Date.now();
    emit();
  }
}

export function showBanner() {
  gameState.bannerAt = Date.now();
  emit();
}

export function discover(id: string) {
  if (gameState.found.has(id)) return;
  gameState.found.add(id);
  gameState.toast = { id, at: Date.now() };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify([...gameState.found]));
  } catch {
    /* progress just won't persist */
  }
  emit();
}

/* ------------------------------------------------------------------ */
/*  Layout data (shared by rendering and collision)                    */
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

const SIGNS = ["拉麺", "居酒屋", "薬局", "寿司", "焼肉", "喫茶", "酒場", "旅館", "書店", "珈琲", "古着", "本屋"];
const BODY = ["#142d49", "#1b3152", "#173e52", "#182747", "#182b4c", "#123b50", "#20294d", "#172f49"];

export const CENTRAL_ROADS = [10, -20];
export const PLAZA = { x: 0, z: -38, r: 8.5 };

function inPlazaGap(z: number) {
  return z < -28 && z > -48;
}

export const MODERN_BUILDINGS: BuildingData[] = (() => {
  const r = mulberry32(21);
  const list: BuildingData[] = [];
  let i = 0;
  for (const side of [-1, 1]) {
    for (let z = 20; z > -60; z -= 8.8 + r() * 1.6) {
      if (inPlazaGap(z) || CENTRAL_ROADS.some((rz) => Math.abs(z - rz) < 3.8)) continue;
      list.push({
        x: side * 7,
        z,
        width: 2.5 + r() * 0.5,
        depth: 2.7 + r() * 0.4,
        height: 6 + Math.floor(r() * 9),
        color: BODY[i % BODY.length],
        style: i % 3,
        sign: SIGNS[(i * 5 + (side > 0 ? 3 : 0)) % SIGNS.length],
        signColor: NEON[i % NEON.length],
      });
      i++;
    }
    for (let z = 14; z > -58; z -= 12.5 + r() * 2.5) {
      if (inPlazaGap(z) || CENTRAL_ROADS.some((rz) => Math.abs(z - rz) < 4.2)) continue;
      list.push({
        x: side * 12.5,
        z,
        width: 3,
        depth: 3,
        height: 9 + Math.floor(r() * 12),
        color: BODY[(i + 3) % BODY.length],
        style: (i + 1) % 3,
      });
      i++;
    }
  }
  return list;
})();

export const CENTRAL_LIGHTS = (() => {
  const list: { x: number; z: number; color: string }[] = [];
  let i = 0;
  for (let z = 18; z > -60; z -= 9) {
    if (inPlazaGap(z)) continue;
    for (const side of [-1, 1]) {
      list.push({
        x: side * 4.15,
        z,
        color: (i + (side > 0 ? 1 : 0)) % 2 === 0 ? "#57edff" : "#ff5fb0",
      });
    }
    i++;
  }
  return list;
})();

export const VENDING = [
  { x: -5.05, z: -12, c: "#7df9ff" },
  { x: 5.05, z: -1.5, c: "#ff8ad0" },
  { x: -5.05, z: 14, c: "#ffd86a" },
  { x: 5.05, z: -55, c: "#7df9ff" },
];

export const CENTRAL_TREES = [-1, 1].flatMap((side) =>
  [-16, -5, 6, 17, -54].map((z, i) => ({
    x: side * 5.2,
    z: z + (side > 0 ? 1.2 : 0),
    sakura: (i + (side > 0 ? 1 : 0)) % 2 === 0,
  }))
);

export type HouseData = {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: string;
  roof: string;
  facing: 1 | -1;
  shop: boolean;
};

const WOODS = ["#8a6a4a", "#6d5a48", "#a5845e", "#7a5c44", "#8d7355"];
const ROOFS = ["#3b4452", "#434a5a", "#2f3846"];

export const SENTO = { x: -9.5, z: -98, w: 6.4, d: 7.2, h: 6.5 };
export const ECHO_LOT = { x: 9, z: -84 };

export const HOUSES: HouseData[] = (() => {
  const r = mulberry32(5);
  const list: HouseData[] = [];
  for (const side of [-1, 1]) {
    for (let z = -68; z > -136; z -= 6.4) {
      if (side === 1 && Math.abs(z - ECHO_LOT.z) < 6) continue;
      if (side === -1 && Math.abs(z - SENTO.z) < 7) continue;
      const width = 3.4 + r() * 0.4;
      list.push({
        x: side * (4.2 + width / 2 + r() * 0.3),
        z: z + (r() - 0.5) * 0.6,
        width,
        depth: 5.2 + r() * 0.6,
        height: 4.2 + r() * 1.8,
        color: WOODS[Math.floor(r() * WOODS.length)],
        roof: ROOFS[Math.floor(r() * ROOFS.length)],
        facing: side === 1 ? -1 : 1,
        shop: r() > 0.55,
      });
    }
  }
  return list;
})();

export const CLOCK_TOWER = { x: 0, z: -38, h: 22 };

export const TORII_GATES = [
  { z: -146, s: 1.0 },
  { z: -155, s: 0.9 },
  { z: -164, s: 0.8 },
];

export const STONE_LANTERNS = (() => {
  const list: { x: number; z: number }[] = [];
  for (let z = -150; z > -176; z -= 8) {
    list.push({ x: -2.9, z }, { x: 2.9, z });
  }
  return list;
})();

export const FOX = { x: -13, z: -160 };

/** Shrine hill: stairs climb from z=-176 to the platform at z<=-188. */
export const STAIRS = { zStart: -176, zEnd: -188, step: 0.8, rise: 0.16, halfWidth: 3.2 };
export const PLATFORM = { zFront: -188, zBack: -201, halfWidth: 7.2, h: 2.4 };
export const SHRINE_HALL = { x: 0, z: -196, w: 8, d: 5, h: 3.4 };

export function groundY(x: number, z: number) {
  if (Math.abs(x) < PLATFORM.halfWidth && z <= PLATFORM.zFront && z >= PLATFORM.zBack) {
    return PLATFORM.h;
  }
  if (
    Math.abs(x) < STAIRS.halfWidth &&
    z <= STAIRS.zStart &&
    z > STAIRS.zEnd
  ) {
    return Math.min(
      PLATFORM.h,
      (Math.floor((STAIRS.zStart - z) / STAIRS.step) + 1) * STAIRS.rise
    );
  }
  return 0;
}

export const CEDARS = (() => {
  const r = mulberry32(33);
  const list: { x: number; z: number; s: number }[] = [];
  const add = (zMin: number, zMax: number, xMin: number, xMax: number, count: number) => {
    for (let n = 0; n < count; n++) {
      const side = r() > 0.5 ? 1 : -1;
      const x = side * (xMin + r() * (xMax - xMin));
      const z = zMin + r() * (zMax - zMin);
      if (Math.hypot(x - FOX.x, z - FOX.z) < 4.5) continue;
      list.push({ x, z, s: 0.8 + r() * 0.7 });
    }
  };
  add(-205, -140, 6.5, 26, 80); // shrine forest
  add(-140, -62, 14, 26, 24); // old town outskirts
  add(-60, -30, 20, 28, 8);
  return list;
})();

export const COAST = {
  hutA: { x: -8.5, z: -216 },
  hutB: { x: 8.5, z: -223 },
  hutC: { x: -8.5, z: -243 },
  lighthouse: { x: 13, z: -238 },
};

/* ------------------------------------------------------------------ */
/*  Collision (2D boxes with a height; circles resolved against them)  */
/* ------------------------------------------------------------------ */
type Box = { x: number; z: number; hw: number; hd: number; h: number };

const box = (x: number, z: number, hw: number, hd: number, h: number): Box => ({ x, z, hw, hd, h });

export const COLLIDERS: Box[] = [
  ...MODERN_BUILDINGS.map((b) => box(b.x, b.z, b.width / 2, b.depth / 2, b.height)),
  ...HOUSES.map((h) => box(h.x, h.z, h.width / 2, h.depth / 2, h.height)),
  box(SENTO.x, SENTO.z, SENTO.w / 2, SENTO.d / 2, SENTO.h),
  box(SENTO.x - 2.2, SENTO.z - 1.5, 0.8, 0.8, 16),
  box(CLOCK_TOWER.x, CLOCK_TOWER.z, 1.7, 1.7, CLOCK_TOWER.h),
  ...VENDING.map((v) => box(v.x, v.z, 0.35, 0.35, 1.2)),
  ...CENTRAL_TREES.map((t) => box(t.x, t.z, 0.25, 0.25, 2.6)),
  // Shrine: torii pillars, lanterns, stair walls, platform walls, hall
  ...TORII_GATES.flatMap((g) => [
    box(-3.4 * g.s, g.z, 0.3, 0.3, 6),
    box(3.4 * g.s, g.z, 0.3, 0.3, 6),
  ]),
  ...STONE_LANTERNS.map((l) => box(l.x, l.z, 0.3, 0.3, 2)),
  box(-3.5, (STAIRS.zStart + STAIRS.zEnd) / 2, 0.3, 6.2, 3),
  box(3.5, (STAIRS.zStart + STAIRS.zEnd) / 2, 0.3, 6.2, 3),
  box(-5.2, PLATFORM.zFront, 2, 0.3, 3),
  box(5.2, PLATFORM.zFront, 2, 0.3, 3),
  box(-PLATFORM.halfWidth, (PLATFORM.zFront + PLATFORM.zBack) / 2, 0.3, 6.6, 3),
  box(PLATFORM.halfWidth, (PLATFORM.zFront + PLATFORM.zBack) / 2, 0.3, 6.6, 3),
  box(0, PLATFORM.zBack, PLATFORM.halfWidth, 0.3, 3),
  box(SHRINE_HALL.x, SHRINE_HALL.z, SHRINE_HALL.w / 2, SHRINE_HALL.d / 2, 8),
  box(FOX.x, FOX.z, 0.5, 0.5, 1.4),
  // Cedar trunks the player can actually reach
  ...CEDARS.filter((c) => Math.abs(c.x) < 17).map((c) => box(c.x, c.z, 0.4, 0.4, 4)),
  // Coast
  box(COAST.hutA.x, COAST.hutA.z, 1.6, 1.4, 3),
  box(COAST.hutB.x, COAST.hutB.z, 1.6, 1.4, 3),
  box(COAST.hutC.x, COAST.hutC.z, 1.6, 1.4, 3),
  box(COAST.lighthouse.x - 2, COAST.lighthouse.z, 1.5, 3, 4),
];

/** Push a circle (radius) at pos out of every box it overlaps. Mutates pos. */
export function resolveCollisions(pos: THREE.Vector3, radius: number, y = 0) {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of COLLIDERS) {
      if (y >= b.h) continue;
      if (Math.abs(pos.z - b.z) > b.hd + radius + 0.5) continue;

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
