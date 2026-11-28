import { useEffect, useRef, useState } from "react";
import { MoonIcon, SunIcon } from "./icons";

type CameraMode = "third" | "first";

type JoystickRef = {
  current: { x: number; y: number };
};

type CameraLookRef = {
  current: { yaw: number; pitch: number };
};

type GameControlsProps = {
  joystick: JoystickRef;
  cameraLook: CameraLookRef;
  cameraMode: CameraMode;
  onToggleCamera: () => void;
  isDay: boolean;
  onToggleTime: () => void;
};

const BASE_RADIUS = 64; // matches .joystick-base size (128px)
const MAX_DISTANCE = 46; // how far the knob can travel
const RUN_RING = 0.92; // keep in sync with RUN_START in Player.tsx

function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="12" cy="7" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M5.5 20c.6-3.8 3.2-6 6.5-6s5.9 2.2 6.5 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export default function GameControls({
  joystick,
  cameraLook,
  cameraMode,
  onToggleCamera,
  isDay,
  onToggleTime,
}: GameControlsProps) {
  const activeJoystickPointer = useRef<number | null>(null);
  const activeLookPointer = useRef<number | null>(null);
  const lastLookPosition = useRef({ x: 0, y: 0 });
  const origin = useRef({ x: 0, y: 0 });

  const [knob, setKnob] = useState({ x: 0, y: 0 });
  // Floating joystick: null = resting spot, otherwise where the thumb landed.
  const [floating, setFloating] = useState<{ x: number; y: number } | null>(
    null
  );
  const [strength, setStrength] = useState(0);
  const [showHint, setShowHint] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowHint(false), 6000);
    return () => window.clearTimeout(timer);
  }, []);

  const updateJoystick = (clientX: number, clientY: number) => {
    let dx = clientX - origin.current.x;
    let dy = clientY - origin.current.y;

    const distance = Math.hypot(dx, dy);
    if (distance > MAX_DISTANCE) {
      dx = (dx / distance) * MAX_DISTANCE;
      dy = (dy / distance) * MAX_DISTANCE;
    }

    setKnob({ x: dx, y: dy });
    joystick.current.x = dx / MAX_DISTANCE;
    joystick.current.y = dy / MAX_DISTANCE;
    setStrength(Math.hypot(dx, dy) / MAX_DISTANCE);
  };

  const resetJoystick = () => {
    activeJoystickPointer.current = null;
    setKnob({ x: 0, y: 0 });
    setFloating(null);
    setStrength(0);
    joystick.current.x = 0;
    joystick.current.y = 0;
  };

  const stopCameraLook = (pointerId: number) => {
    if (activeLookPointer.current === pointerId) {
      activeLookPointer.current = null;
    }
  };

  const baseStyle = floating
    ? {
        left: floating.x - BASE_RADIUS,
        top: floating.y - BASE_RADIUS,
        bottom: "auto",
      }
    : undefined;

  return (
    <div className="game-controls">
      {/* Right side: drag to look */}
      <div
        className="camera-look-zone"
        aria-label="Drag to look around"
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          if (activeLookPointer.current !== null) return;

          event.preventDefault();
          activeLookPointer.current = event.pointerId;
          lastLookPosition.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
          setShowHint(false);
        }}
        onPointerMove={(event) => {
          if (activeLookPointer.current !== event.pointerId) return;

          event.preventDefault();

          const deltaX = event.clientX - lastLookPosition.current.x;
          const deltaY = event.clientY - lastLookPosition.current.y;
          lastLookPosition.current = { x: event.clientX, y: event.clientY };

          const sensitivity = 0.005;

          cameraLook.current.yaw -= deltaX * sensitivity;
          cameraLook.current.pitch = Math.max(
            -0.12,
            Math.min(0.95, cameraLook.current.pitch - deltaY * sensitivity)
          );
        }}
        onPointerUp={(event) => stopCameraLook(event.pointerId)}
        onPointerCancel={(event) => stopCameraLook(event.pointerId)}
        onLostPointerCapture={(event) => stopCameraLook(event.pointerId)}
      />

      {/* Left side: floating move zone. The stick appears where you touch. */}
      <div
        className="move-zone"
        aria-label="Drag to move"
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          if (activeJoystickPointer.current !== null) return;

          event.preventDefault();
          activeJoystickPointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          setShowHint(false);

          const zone = event.currentTarget.getBoundingClientRect();
          const margin = BASE_RADIUS + 12;
          const x = Math.min(
            Math.max(event.clientX, zone.left + margin),
            zone.right - margin
          );
          const y = Math.min(
            Math.max(event.clientY, zone.top + margin),
            zone.bottom - margin
          );

          origin.current = { x, y };
          setFloating({ x, y });
          updateJoystick(event.clientX, event.clientY);
        }}
        onPointerMove={(event) => {
          if (activeJoystickPointer.current !== event.pointerId) return;
          updateJoystick(event.clientX, event.clientY);
        }}
        onPointerUp={(event) => {
          if (activeJoystickPointer.current === event.pointerId) resetJoystick();
        }}
        onPointerCancel={(event) => {
          if (activeJoystickPointer.current === event.pointerId) resetJoystick();
        }}
        onLostPointerCapture={(event) => {
          if (activeJoystickPointer.current === event.pointerId) resetJoystick();
        }}
      />

      {/* Visual only */}
      <div
        className={`joystick-base${floating ? " is-active" : ""}${
          strength > RUN_RING ? " is-running" : ""
        }`}
        style={baseStyle}
      >
        <div
          className="joystick-knob"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      {/* Camera view switch */}
      <button
        type="button"
        className="view-switch"
        onClick={onToggleCamera}
        aria-label={
          cameraMode === "third"
            ? "Switch to first person view"
            : "Switch to third person view"
        }
      >
        <span
          className={`view-switch-option${
            cameraMode === "third" ? " is-on" : ""
          }`}
        >
          <PersonIcon />
        </span>
        <span
          className={`view-switch-option${
            cameraMode === "first" ? " is-on" : ""
          }`}
        >
          <EyeIcon />
        </span>
      </button>

      {/* Day / night switch */}
      <button
        type="button"
        className="time-switch"
        onClick={onToggleTime}
        aria-label={isDay ? "Switch to night" : "Switch to day"}
      >
        {isDay ? <SunIcon /> : <MoonIcon />}
      </button>

      {showHint && (
        <div className="control-hint" aria-hidden="true">
          <span>Drag left to move</span>
          <i />
          <span>Drag right to look</span>
        </div>
      )}
    </div>
  );
}
