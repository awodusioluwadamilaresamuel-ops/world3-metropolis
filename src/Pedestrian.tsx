import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import * as THREE from "three";

type PedestrianProps = {
  x: number;
  z: number;
  speed: number; // world units per second along the sidewalk
  direction: number; // +1 walks toward +z, -1 toward -z
  tint: string;
};

const WALK_ANIM_BASE_SPEED = 2.0; // matches Player.tsx

// NPCs use the same rigged model as the main character.
export default function Pedestrian({
  x,
  z,
  speed,
  direction,
  tint,
}: PedestrianProps) {
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF("/models/player.glb");

  const model = useMemo(() => {
    const copy = clone(scene);
    copy.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        const material = (
          object.material as THREE.MeshStandardMaterial
        ).clone();
        material.color.set(tint);
        material.emissive.set(tint);
        material.emissiveIntensity = 0.08;
        object.material = material;
      }
    });
    return copy;
  }, [scene, tint]);

  const { actions } = useAnimations(animations, model);

  useEffect(() => {
    const walk = actions.walk;
    if (!walk) return;
    walk.reset().play();
    walk.timeScale = speed / WALK_ANIM_BASE_SPEED;
    // Start each NPC at a different point of the stride.
    walk.time = (x * 7.3 + z * 1.7) % walk.getClip().duration;
    return () => {
      walk.stop();
    };
  }, [actions, speed, x, z]);

  useFrame((_, rawDelta) => {
    if (!group.current) return;
    const delta = Math.min(rawDelta, 0.05);
    const npc = group.current;

    npc.position.z += speed * direction * delta;

    if (npc.position.z > 22) npc.position.z = -22;
    if (npc.position.z < -22) npc.position.z = 22;
  });

  return (
    <group
      ref={group}
      position={[x, 0, z]}
      rotation={[0, direction > 0 ? 0 : Math.PI, 0]}
    >
      <primitive object={model} />
    </group>
  );
}
