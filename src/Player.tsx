import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import * as THREE from "three";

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
};

// Tuning
const WALK_SPEED = 2.6; // top walking speed (was 4.2: felt too fast)
const RUN_SPEED = 5.2; // sprint speed
const JOYSTICK_DEADZONE = 0.12; // ignore tiny thumb jitter
const RUN_START = 0.85; // joystick strength where walk blends into run
const WALK_ANIM_BASE_SPEED = 2.0; // world speed the walk clip looks right at
const RUN_ANIM_BASE_SPEED = 4.6; // world speed the run clip looks right at
// If your model walks backwards, change to Math.PI.
const MODEL_FACING_OFFSET = 0;

const UP = new THREE.Vector3(0, 1, 0);

export default function Player({
  cameraMode,
  joystick,
  cameraLook,
}: PlayerProps) {
  const player = useRef<THREE.Group>(null);
  const keys = useRef<Record<string, boolean>>({});
  const currentAction = useRef<THREE.AnimationAction | null>(null);
  const velocity = useRef(new THREE.Vector3());
  const desiredVelocity = useRef(new THREE.Vector3());
  const forward = useRef(new THREE.Vector3());
  const right = useRef(new THREE.Vector3());
  const camPos = useRef(new THREE.Vector3());
  const camTarget = useRef(new THREE.Vector3());
  const targetQuat = useRef(new THREE.Quaternion());

  const { camera } = useThree();

  const { scene, animations } = useGLTF("/models/player.glb");
  const model = useMemo(() => clone(scene), [scene]);
  const { actions } = useAnimations(animations, model);

  useEffect(() => {
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
  }, [model]);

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

  useFrame((_, rawDelta) => {
    if (!player.current) return;

    // Clamp delta so tab switches / lag spikes don't teleport the player.
    const delta = Math.min(rawDelta, 0.05);
    const character = player.current;

    const yaw = cameraLook?.current.yaw ?? 0;
    const pitch = cameraLook?.current.pitch ?? 0.34;

    // Camera-relative axes built from yaw (stable, no camera-lerp drift).
    // Third-person camera sits at (+sin yaw, +cos yaw) behind the player,
    // so "forward" (away from the camera) is (-sin yaw, -cos yaw).
    forward.current.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.current.crossVectors(forward.current, UP).normalize();

    // Input: joystick wins, keyboard is a desktop fallback (Shift = run).
    const jx = joystick.current.x;
    const jy = -joystick.current.y; // screen-down is +y, so invert
    const joyLen = Math.min(Math.hypot(jx, jy), 1);

    let inputX = 0;
    let inputForward = 0;
    let strength = 0; // 0..1 after deadzone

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
        strength = keys.current.ShiftLeft || keys.current.ShiftRight ? 1 : 0.7;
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

    character.position.x = THREE.MathUtils.clamp(
      character.position.x + velocity.current.x * delta,
      -20,
      20
    );
    character.position.z = THREE.MathUtils.clamp(
      character.position.z + velocity.current.z * delta,
      -24,
      24
    );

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

    // Camera.
    if (cameraMode === "third") {
      character.visible = true;

      const distance = 6;
      const horizontalDistance = distance * Math.cos(pitch);

      camPos.current.set(
        character.position.x + Math.sin(yaw) * horizontalDistance,
        1.2 + distance * Math.sin(pitch),
        character.position.z + Math.cos(yaw) * horizontalDistance
      );
      camTarget.current.set(
        character.position.x,
        1.2,
        character.position.z
      );

      camera.position.lerp(camPos.current, 1 - Math.exp(-8 * delta));
      camera.lookAt(camTarget.current);
    } else {
      character.visible = false;

      camPos.current.set(
        character.position.x,
        1.65,
        character.position.z
      );
      camTarget.current.set(
        character.position.x - Math.sin(yaw) * 10 * Math.cos(pitch),
        1.65 + Math.sin(pitch) * 10,
        character.position.z - Math.cos(yaw) * 10 * Math.cos(pitch)
      );

      camera.position.lerp(camPos.current, 1 - Math.exp(-12 * delta));
      camera.lookAt(camTarget.current);
    }
  });

  return (
    <group ref={player} position={[0, 0, 0]}>
      <primitive object={model} />
    </group>
  );
}

useGLTF.preload("/models/player.glb");
