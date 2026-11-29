import { useEffect, useRef, useState } from "react";
import { useGame } from "./common";
import {
  DISCOVERIES,
  DISTRICTS,
  playerPos,
  ROUTE,
} from "./world";

type HudProps = {
  cameraLook: { current: { yaw: number; pitch: number } };
};

const MAP = 112; // css px
const MAP_RANGE = 60; // world units from centre to edge

export default function Hud({ cameraLook }: HudProps) {
  const game = useGame();
  const [journal, setJournal] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tracker = useRef<HTMLDivElement>(null);

  const district = DISTRICTS.find((d) => d.id === game.districtId) ?? DISTRICTS[0];
  const total = DISCOVERIES.length;
  const toast = game.toast ? DISCOVERIES.find((d) => d.id === game.toast!.id) : null;

  // Minimap + tracker, redrawn ~30 times a second.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    el.width = MAP * ratio;
    el.height = MAP * ratio;
    const ctx = el.getContext("2d")!;
    let raf = 0;
    let last = 0;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 33) return;
      last = now;

      const yaw = cameraLook.current.yaw;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const k = MAP / 2 / MAP_RANGE;

      const toScreen = (x: number, z: number): [number, number] => {
        const dx = x - playerPos.x;
        const dz = z - playerPos.z;
        return [
          MAP / 2 + (dx * rx + dz * rz) * k,
          MAP / 2 - (dx * fx + dz * fz) * k,
        ];
      };

      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, MAP, MAP);
      ctx.save();
      ctx.beginPath();
      ctx.arc(MAP / 2, MAP / 2, MAP / 2 - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(10,22,40,0.82)";
      ctx.fillRect(0, 0, MAP, MAP);

      // Route, coloured by district
      const colors = ["#7df3ff", "#ffb86a", "#9fe0a0", "#ffe08a"];
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      DISTRICTS.forEach((d, i) => {
        const [x1, y1] = toScreen(0, Math.min(d.zFrom, ROUTE.zMax));
        const [x2, y2] = toScreen(0, Math.max(d.zTo, ROUTE.zMin));
        ctx.strokeStyle = colors[i % colors.length] + "88";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });

      // Landmarks
      let best: { name: string; dist: number } | null = null;
      DISCOVERIES.forEach((d) => {
        const found = game.found.has(d.id);
        const dist = Math.hypot(d.x - playerPos.x, d.z - playerPos.z);
        if (d.kind === "landmark" && !found && (!best || dist < best.dist)) {
          best = { name: d.name, dist };
        }
        if (d.kind !== "landmark" && !found) return;
        const [sx, sy] = toScreen(d.x, d.z);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = found ? "#6fe8b0" : "#ffd76a";
        ctx.fillRect(-3.5, -3.5, 7, 7);
        ctx.restore();
      });

      ctx.restore();

      // Player arrow (always points up = camera forward)
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(MAP / 2, MAP / 2 - 7);
      ctx.lineTo(MAP / 2 + 5, MAP / 2 + 5);
      ctx.lineTo(MAP / 2, MAP / 2 + 2);
      ctx.lineTo(MAP / 2 - 5, MAP / 2 + 5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(125,243,255,0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(MAP / 2, MAP / 2, MAP / 2 - 1, 0, Math.PI * 2);
      ctx.stroke();

      if (tracker.current) {
        const target = best as { name: string; dist: number } | null;
        tracker.current.textContent = target
          ? `◆ ${target.name} · ${Math.round(target.dist)} m`
          : "◆ Explore Aokami freely";
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [cameraLook, game]);

  return (
    <div className="hud">
      <div className="hud-map-wrap">
        <canvas ref={canvas} className="hud-map" style={{ width: MAP, height: MAP }} />
        <div ref={tracker} className="hud-tracker" />
        <button type="button" className="hud-count" onClick={() => setJournal(true)}>
          ◇ {game.found.size}/{total} DISCOVERED
        </button>
      </div>

      <div key={game.bannerAt} className="hud-banner">
        <span>{district.jp}</span>
        <b>{district.name}</b>
      </div>

      {toast && (
        <div key={game.toast!.at} className="hud-toast">
          <small>{toast.kind === "echo" ? "ECHO FOUND" : toast.kind === "hidden" ? "HIDDEN PLACE FOUND" : "LANDMARK DISCOVERED"}</small>
          <b>{toast.name}</b>
          <em>
            {game.found.size} / {total}
          </em>
        </div>
      )}

      {journal && (
        <div className="hud-journal" onClick={() => setJournal(false)}>
          <div className="hud-journal-card" onClick={(e) => e.stopPropagation()}>
            <div className="hud-journal-head">
              <b>JOURNAL</b>
              <span>
                {game.found.size} / {total}
              </span>
              <button type="button" onClick={() => setJournal(false)} aria-label="Close">
                ×
              </button>
            </div>
            <div className="hud-journal-list">
              {DISCOVERIES.map((d) => {
                const found = game.found.has(d.id);
                return (
                  <div key={d.id} className={`hud-entry${found ? " is-found" : ""}`}>
                    <i>{found ? "◆" : "?"}</i>
                    <div>
                      <b>{found ? d.name : d.kind === "landmark" ? "Unknown landmark" : "Unknown secret"}</b>
                      <p>{found ? d.desc : d.hint}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
