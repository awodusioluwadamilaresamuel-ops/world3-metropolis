import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import * as THREE from "three";
import type { CharacterDef, Phase } from "./world";
import {
  DISCOVERIES,
  ROUTE,
  clipCameraLine,
  dayState,
  discover,
  districtAt,
  gameState,
  groundY,
  playerPos,
  resolveCollisions,
  setDistrict,
  xLimit,
} from "./world";

type CameraMode = "third" | "first";

type CameraLookRef = {
  current: { yaw: number; pitch: number };
};

type PlayerProps = {
  cameraMode: CameraMode;
  joystick: {
    current: { x: number; y: number };
  };
  cameraLook?: CameraLookRef;
  phase: Phase;
  character: CharacterDef;
};

// Tuning
const WALK_SPEED = 2.6; // top walking speed
const RUN_SPEED = 5.2; // sprint speed
const JOYSTICK_DEADZONE = 0.12; // ignore tiny thumb jitter
const RUN_START = 0.92; // joystick strength where walk blends into run
const WALK_ANIM_BASE_SPEED = 2.0; // world speed the walk clip looks right at
const RUN_ANIM_BASE_SPEED = 4.6; // world speed the run clip looks right at
const PLAYER_RADIUS = 0.35; // collision radius against buildings/props
// If your model walks backwards, change to Math.PI.
const MODEL_FACING_OFFSET = 0;

const UP = new THREE.Vector3(0, 1, 0);

export default function Player({
  cameraMode,
  joystick,
  cameraLook,
  phase,
  character: characterDef,
}: PlayerProps) {
  const player = useRef<THREE.Group>(null);
  const rim = useRef<THREE.PointLight>(null);
  const keys = useRef<Record<string, boolean>>({});
  const currentAction = useRef<THREE.AnimationAction | null>(null);
  const materials = useRef<THREE.MeshStandardMaterial[]>([]);
  const velocity = useRef(new THREE.Vector3());
  const desiredVelocity = useRef(new THREE.Vector3());
  const forward = useRef(new THREE.Vector3());
  const right = useRef(new THREE.Vector3());
  const head = useRef(new THREE.Vector3());
  const camWanted = useRef(new THREE.Vector3());
  const camSafe = useRef(new THREE.Vector3());
  const camLook = useRef(new THREE.Vector3(0, 3, -3));
  const targetQuat = useRef(new THREE.Quaternion());
  const playStart = useRef(0);

  const { camera, clock } = useThree();

  const { scene, animations } = useGLTF("/models/player.glb");

  const model = useMemo(() => {
    const copy = clone(scene);
    const list: THREE.MeshStandardMaterial[] = [];
    copy.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        // Own material per character so tints never leak between instances.
        const material = (
          object.material as THREE.MeshStandardMaterial
        ).clone();
        object.material = material;
        list.push(material);
      }
    });
    materials.current = list;
    return copy;
  }, [scene]);

  const { actions } = useAnimations(animations, model);

  // Apply the chosen character's look.
  useEffect(() => {
    materials.current.forEach((material) => {
      material.color.set(characterDef.tint);
      material.emissive.set(characterDef.glow);
      material.emissiveIntensity = 0.1;
    });
  }, [characterDef, model]);

  useEffect(() => {
    if (phase === "playing") playStart.current = clock.elapsedTime;
  }, [phase, clock]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      keys.current[event.code] = true;
    };
    const up = (event: KeyboardEvent) => {
      keys.current[event.code] = false;
    };
    const clear = () => {
      keys.current = {};
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);

    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);

  useFrame((state, rawDelta) => {
    if (!player.current) return;

    // Clamp delta so tab switches / lag spikes don't teleport the player.
    const delta = Math.min(rawDelta, 0.05);
    const character = player.current;
    const live = phase === "playing";

    const yaw = cameraLook?.current.yaw ?? 0;
    const pitch = cameraLook?.current.pitch ?? 0.34;

    // Camera-relative axes built from yaw (stable, no camera-lerp drift).
    // Third-person camera sits at (+sin yaw, +cos yaw) behind the player,
    // so "forward" (away from the camera) is (-sin yaw, -cos yaw).
    forward.current.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.current.crossVectors(forward.current, UP).normalize();

    // Input: joystick wins, keyboard is a desktop fallback (Shift = run).
    let inputX = 0;
    let inputForward = 0;
    let strength = 0; // 0..1 after deadzone

    if (live) {
      const jx = joystick.current.x;
      const jy = -joystick.current.y; // screen-down is +y, so invert
      const joyLen = Math.min(Math.hypot(jx, jy), 1);

      if (joyLen > 0) {
        inputX = jx / Math.hypot(jx, jy);
        inputForward = jy / Math.hypot(jx, jy);
        strength =
          joyLen < JOYSTICK_DEADZONE
            ? 0
            : (joyLen - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
      } else {
        const kx =
          (keys.current.KeyD || keys.current.ArrowRight ? 1 : 0) -
          (keys.current.KeyA || keys.current.ArrowLeft ? 1 : 0);
        const kf =
          (keys.current.KeyW || keys.current.ArrowUp ? 1 : 0) -
          (keys.current.KeyS || keys.current.ArrowDown ? 1 : 0);
        const kLen = Math.hypot(kx, kf);
        if (kLen > 0) {
          inputX = kx / kLen;
          inputForward = kf / kLen;
          strength =
            keys.current.ShiftLeft || keys.current.ShiftRight ? 1 : 0.7;
        }
      }
    }

    // Gentle response curve: small pushes = slow walk, edge of the stick = run.
    const walkT = Math.min(strength / 0.8, 1);
    const walkSpeed = WALK_SPEED * Math.pow(walkT, 1.35);
    const runBlend = THREE.MathUtils.smoothstep(strength, RUN_START, 1);
    const targetSpeed = THREE.MathUtils.lerp(walkSpeed, RUN_SPEED, runBlend);
    const running = runBlend > 0.5;
    const inputMagnitude = strength;

    desiredVelocity.current
      .copy(right.current)
      .multiplyScalar(inputX)
      .addScaledVector(forward.current, inputForward);

    if (desiredVelocity.current.lengthSq() > 0) {
      desiredVelocity.current.normalize().multiplyScalar(targetSpeed);
    }

    // Smooth acceleration / deceleration.
    const acceleration = inputMagnitude > 0 ? 12 : 16;
    velocity.current.lerp(
      desiredVelocity.current,
      1 - Math.exp(-acceleration * delta)
    );

    const prevX = character.position.x;
    const prevZ = character.position.z;

    character.position.z = THREE.MathUtils.clamp(
      character.position.z + velocity.current.z * delta,
      ROUTE.zMin,
      ROUTE.zMax
    );
    const limit = xLimit(character.position.z);
    character.position.x = THREE.MathUtils.clamp(
      character.position.x + velocity.current.x * delta,
      -limit,
      limit
    );

    // Solid buildings and props: slide along them instead of walking through.
    resolveCollisions(character.position, PLAYER_RADIUS, 0);

    // Follow the ground (shrine stairs), smoothly.
    const targetY = groundY(character.position.x, character.position.z);
    character.position.y +=
      (targetY - character.position.y) * Math.min(1, 14 * delta);

    // Share position with the HUD/world, track district + discoveries.
    playerPos.copy(character.position);
    if (live) {
      setDistrict(districtAt(character.position.z).id);
      for (const d of DISCOVERIES) {
        if (gameState.found.has(d.id)) continue;
        if (d.kind === "echo" && dayState.t > 0.4) continue;
        const dist = Math.hypot(
          character.position.x - d.x,
          character.position.z - d.z
        );
        if (dist < d.radius) discover(d.id);
      }
    }

    // Use the real displacement as speed so the walk animation stops at walls.
    if (delta > 0.0001) {
      velocity.current.x = (character.position.x - prevX) / delta;
      velocity.current.z = (character.position.z - prevZ) / delta;
    }

    const currentSpeed = velocity.current.length();
    const moving = currentSpeed > 0.15;

    // Animation selection + speed sync (reduces foot sliding).
    const nextAction = moving
      ? running
        ? actions.run ?? actions.walk
        : actions.walk
      : actions.idle;

    if (nextAction && currentAction.current !== nextAction) {
      currentAction.current?.fadeOut(0.2);
      nextAction.reset().fadeIn(0.2).play();
      currentAction.current = nextAction;
    }

    if (currentAction.current && moving) {
      const base =
        currentAction.current === actions.run
          ? RUN_ANIM_BASE_SPEED
          : WALK_ANIM_BASE_SPEED;
      currentAction.current.timeScale = THREE.MathUtils.clamp(
        currentSpeed / base,
        0.5,
        1.6
      );
    } else if (currentAction.current) {
      currentAction.current.timeScale = 1;
    }

    // Face the direction of travel. Assumes the model's front is +Z.
    if (moving) {
      const targetRotation =
        Math.atan2(velocity.current.x, velocity.current.z) +
        MODEL_FACING_OFFSET;
      targetQuat.current.setFromAxisAngle(UP, targetRotation);
      character.quaternion.slerp(
        targetQuat.current,
        1 - Math.exp(-10 * delta)
      );
    }

    // Soft light that follows the player so they stay readable at night.
    if (rim.current) {
      const toCam = camWanted.current
        .copy(camera.position)
        .sub(character.position);
      toCam.y = 0;
      if (toCam.lengthSq() > 0.0001) toCam.normalize().multiplyScalar(1.6);
      rim.current.position.set(
        character.position.x + toCam.x,
        character.position.y + 2.6,
        character.position.z + toCam.z
      );
      rim.current.intensity = THREE.MathUtils.lerp(8, 1.2, dayState.t);
    }

    // Camera.
    const elapsed = state.clock.elapsedTime;

    if (phase === "intro" || phase === "select") {
      // Cinematic orbit for the title and character-select screens.
      const wanted = camWanted.current;
      const look = head.current;
      let shift = 0;
      let angle: number;

      if (phase === "intro") {
        angle = elapsed * 0.12 + 0.5;
        wanted.set(Math.sin(angle) * 13, 5.5, Math.cos(angle) * 13 - 2);
        look.set(0, 3.2, -3);
      } else {
        angle = elapsed * 0.35 + 0.4;
        wanted.set(Math.sin(angle) * 3.7, 1.55, Math.cos(angle) * 3.7);
        look.set(0, 1.05, 0);
        shift = 1.0; // push the character toward the right of the screen
      }

      if (shift) {
        const rx = Math.cos(angle);
        const rz = -Math.sin(angle);
        wanted.x -= rx * shift;
        wanted.z -= rz * shift;
        look.x -= rx * shift;
        look.z -= rz * shift;
      }

      character.visible = true;
      camera.position.lerp(wanted, 1 - Math.exp(-2.5 * delta));
      camLook.current.lerp(look, 1 - Math.exp(-3 * delta));
      camera.lookAt(camLook.current);
      return;
    }

    // Ease out of the cinematic camera for the first moments of play.
    const follow = elapsed - playStart.current < 1.6 ? 3.5 : 8;

    if (cameraMode === "third") {
      character.visible = true;

      const distance = 6;
      const horizontalDistance = distance * Math.cos(pitch);

      head.current.set(character.position.x, character.position.y + 1.2, character.position.z);
      camWanted.current.set(
        character.position.x + Math.sin(yaw) * horizontalDistance,
        character.position.y + 1.2 + distance * Math.sin(pitch),
        character.position.z + Math.cos(yaw) * horizontalDistance
      );

      // Never let the camera end up inside a building.
      clipCameraLine(head.current, camWanted.current, camSafe.current);

      camera.position.lerp(camSafe.current, 1 - Math.exp(-follow * delta));
      resolveCollisions(camera.position, 0.4, camera.position.y);
      camera.lookAt(head.current);
      camLook.current.copy(head.current);
    } else {
      character.visible = false;

      camWanted.current.set(
        character.position.x,
        character.position.y + 1.65,
        character.position.z
      );
      head.current.set(
        character.position.x - Math.sin(yaw) * 10 * Math.cos(pitch),
        character.position.y + 1.65 + Math.sin(pitch) * 10,
        character.position.z - Math.cos(yaw) * 10 * Math.cos(pitch)
      );

      camera.position.lerp(camWanted.current, 1 - Math.exp(-12 * delta));
      camera.lookAt(head.current);
      camLook.current.copy(head.current);
    }
  });

  return (
    <>
      <group ref={player} position={[0, 0, 0]}>
        <primitive object={model} />
      </group>
      <pointLight
        ref={rim}
        color="#bfe6ff"
        intensity={8}
        distance={9}
        decay={2}
      />
    </>
  );
}

useGLTF.preload("/models/player.glb");
