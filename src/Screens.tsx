import type { CSSProperties } from "react";
import type { CharacterDef } from "./world";
import { MoonIcon, SunIcon } from "./icons";

export function IntroScreen({ onEnter }: { onEnter: () => void }) {
  return (
    <section className="intro-screen">
      <div className="intro-kanji" aria-hidden="true">
        世界
      </div>

      <div className="intro-content">
        <p className="intro-kicker">
          <i />
          WELCOME TO DRAY&rsquo;S WORLD
        </p>

        <h1 className="intro-title">
          WORLD<span>³</span>
        </h1>

        <div className="intro-line" />

        <p className="intro-copy">
          A city that never sleeps, waiting to be lived in.
          <br />
          Your story starts here.
        </p>

        <button className="intro-enter" onClick={onEnter}>
          ENTER THE CITY <span>↗</span>
        </button>
      </div>

      <div className="intro-footer">
        NEON METROPOLIS
        <span>DAY &amp; NIGHT &nbsp;·&nbsp; OPEN WORLD &nbsp;·&nbsp; LIVE CITY</span>
      </div>
    </section>
  );
}

type SelectScreenProps = {
  characters: CharacterDef[];
  selectedId: string;
  onSelect: (id: string) => void;
  isDay: boolean;
  onSetDay: (day: boolean) => void;
  onStart: () => void;
  onBack: () => void;
};

export function SelectScreen({
  characters,
  selectedId,
  onSelect,
  isDay,
  onSetDay,
  onStart,
  onBack,
}: SelectScreenProps) {
  const selected =
    characters.find((c) => c.id === selectedId) ?? characters[0];

  return (
    <section className="select-screen">
      <button
        type="button"
        className="select-back"
        onClick={onBack}
        aria-label="Back"
      >
        ‹
      </button>

      <div className="select-panel">
        <p className="select-kicker">CHOOSE YOUR CHARACTER</p>
        <h2 className="select-name" style={{ color: selected.glow }}>
          {selected.name}
        </h2>
        <p className="select-role">{selected.role}</p>

        <p className="select-label">TIME OF DAY</p>
        <div className="select-time">
          <button
            type="button"
            className={!isDay ? "is-on" : ""}
            onClick={() => onSetDay(false)}
          >
            <MoonIcon size={16} /> NIGHT
          </button>
          <button
            type="button"
            className={isDay ? "is-on" : ""}
            onClick={() => onSetDay(true)}
          >
            <SunIcon size={16} /> DAY
          </button>
        </div>

        <button type="button" className="intro-enter select-start" onClick={onStart}>
          START <span>↗</span>
        </button>
      </div>

      <div className="select-roster">
        {characters.map((c) => (
          <button
            type="button"
            key={c.id}
            className={`roster-card${c.id === selectedId ? " is-on" : ""}`}
            style={{ "--accent": c.glow } as CSSProperties}
            onClick={() => onSelect(c.id)}
          >
            <span className="roster-dot">{c.name[0]}</span>
            <b>{c.name}</b>
          </button>
        ))}
      </div>
    </section>
  );
}
