import { useMemo, useRef, useState } from "react";
import Player from "./Player";
import GameControls from "./GameControls";
import Hud from "./Hud";
import Aokami from "./Aokami";
import { Glow } from "./common";
import { IntroScreen, SelectScreen } from "./Screens";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import * as THREE from "three";
import { CHARACTERS, SKY, dayState, showBanner } from "./world";
import type { Phase } from "./world";

const lerp = THREE.MathUtils.lerp;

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
      scene.fog.near = lerp(20, 30, t);
      scene.fog.far = lerp(85, 105, t);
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

          <Aokami />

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
          onStart={() => {
            setPhase("playing");
            showBanner();
          }}
          onBack={() => setPhase("intro")}
        />
      )}

      {phase === "playing" && <Hud cameraLook={cameraLook} />}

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
