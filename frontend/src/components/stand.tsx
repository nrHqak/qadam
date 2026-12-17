import type { ReactNode } from "react";

/*
  Conveyor training stand, drawn as a technical schematic.
  Wires are coloured only by values the student has already measured, so the
  drawing never reveals the fault before it has been diagnosed.
*/
export const names: Record<string, string> = {
  B1: "Датчик",
  START: "Кнопка",
  PLC: "Контроллер",
  BELT: "Конвейер",
  M1: "Двигатель",
  "I0.0": "Вход",
  "Q0.0": "Выход",
};
type Value = number | undefined;
export type StandProps = {
  values: Record<string, Value>;
  disabled: boolean;
  inspect: (id: string) => void;
  focus?: string;
  running?: boolean;
};

function wire(v: Value) {
  return v === 1 ? "wire on" : v === 0 ? "wire off" : "wire idle";
}
function Led({ x, y, v }: { x: number; y: number; v: Value }) {
  return (
    <circle
      cx={x}
      cy={y}
      r="4.5"
      className={v === 1 ? "led on" : v === 0 ? "led off" : "led"}
    />
  );
}
function Readout({ x, y, v }: { x: number; y: number; v: Value }) {
  return (
    <g transform={`translate(${x} ${y})`} className="readout">
      <rect width="38" height="24" rx="3" />
      <text x="19" y="17" textAnchor="middle" data-v={v ?? "none"}>
        {v ?? "–"}
      </text>
    </g>
  );
}

export function Stand({
  values,
  disabled,
  inspect,
  focus,
  running,
}: StandProps) {
  function part(
    id: string,
    hit: [number, number, number, number],
    children: ReactNode,
  ) {
    const go = () => {
      if (!disabled) inspect(id);
    };
    return (
      <g
        key={id}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label={"Осмотреть " + names[id] + " " + id}
        className={"part" + (focus === id ? " focused" : "")}
        onClick={go}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        }}
      >
        <title>{names[id] + " · " + id}</title>
        <rect
          className="hit"
          x={hit[0]}
          y={hit[1]}
          width={hit[2]}
          height={hit[3]}
          rx="6"
        />
        {children}
      </g>
    );
  }
  const b1 = values["B1"],
    i0 = values["I0.0"],
    q0 = values["Q0.0"];
  return (
    <svg
      viewBox="0 0 960 430"
      className={"stand" + (running ? " running" : "")}
      aria-label="Схема учебного конвейера"
    >
      <defs>
        <pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" fill="#c9cfc6" />
        </pattern>
        <pattern
          id="hatch"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <path d="M0 0v6" stroke="#9aa39c" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="960" height="430" fill="url(#dots)" />

      {/* Wiring: drawn first so equipment sits on top */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path className="wire supply" d="M170 92H300" />
        <path className={wire(b1)} d="M236 236V200H330" />
        <path className={wire(i0)} d="M330 200H386V170" />
        <path className={wire(q0)} d="M562 170V214H858V276" />
      </g>
      <g className="wire-tags">
        <text x="178" y="84">
          24 V · START
        </text>
        <text x="250" y="192">
          B1 → I0.0
        </text>
        <text x="640" y="206">
          Q0.0 → M1
        </text>
      </g>

      {part(
        "START",
        [30, 36, 148, 132],
        <g>
          <rect
            className="body"
            x="40"
            y="46"
            width="128"
            height="112"
            rx="6"
          />
          <circle className="ring" cx="104" cy="92" r="28" />
          <circle className="button-face" cx="104" cy="92" r="19" />
          <path d="m98 83 14 9-14 9Z" className="glyph" />
          <text className="tag" x="104" y="146" textAnchor="middle">
            START
          </text>
        </g>,
      )}

      {part(
        "PLC",
        [292, 22, 386, 158],
        <g>
          <rect
            className="body"
            x="300"
            y="30"
            width="370"
            height="140"
            rx="6"
          />
          <rect
            className="screen"
            x="314"
            y="44"
            width="132"
            height="44"
            rx="3"
          />
          <text className="tag" x="326" y="71">
            PLC · 01
          </text>
          <text className="sub" x="458" y="60">
            CPU
          </text>
          <text className="sub" x="458" y="78">
            RUN
          </text>
          <circle cx="498" cy="74" r="4.5" className="led on" />
          {Array.from({ length: 12 }, (_, i) => (
            <rect
              key={i}
              className="terminal"
              x={522 + i * 11}
              y="46"
              width="7"
              height="36"
              rx="1"
            />
          ))}
        </g>,
      )}
      {part(
        "I0.0",
        [310, 100, 172, 62],
        <g>
          <rect
            className="card"
            x="316"
            y="106"
            width="160"
            height="50"
            rx="4"
          />
          <text className="tag" x="330" y="137">
            I0.0
          </text>
          <Led x={386} y={131} v={i0} />
          <Readout x={426} y={119} v={i0} />
        </g>,
      )}
      {part(
        "Q0.0",
        [488, 100, 172, 62],
        <g>
          <rect
            className="card"
            x="494"
            y="106"
            width="160"
            height="50"
            rx="4"
          />
          <text className="tag" x="508" y="137">
            Q0.0
          </text>
          <Led x={566} y={131} v={q0} />
          <Readout x={604} y={119} v={q0} />
        </g>,
      )}

      {part(
        "BELT",
        [44, 300, 770, 116],
        <g>
          <path className="leg" d="M120 362v40m80-40v40M620 362v40m80-40v40" />
          <rect
            className="belt"
            x="60"
            y="312"
            width="740"
            height="52"
            rx="26"
          />
          <g className="rollers">
            {Array.from({ length: 23 }, (_, i) => (
              <circle key={i} cx={86 + i * 31.5} cy="338" r="13" />
            ))}
          </g>
          <g className="crate">
            <rect x="300" y="240" width="76" height="72" rx="2" />
            <path d="M300 262h76M338 240v72" />
          </g>
          <text className="tag" x="430" y="412" textAnchor="middle">
            КОНВЕЙЕР
          </text>
        </g>,
      )}

      {part(
        "B1",
        [186, 228, 118, 74],
        <g>
          <rect
            className="body"
            x="196"
            y="236"
            width="80"
            height="46"
            rx="4"
          />
          <rect
            className="lens"
            x="276"
            y="246"
            width="10"
            height="26"
            rx="2"
          />
          <path className="beam" d="M286 259H394" />
          <rect
            className="reflector"
            x="396"
            y="246"
            width="8"
            height="26"
            rx="1"
          />
          <text className="tag" x="206" y="265">
            B1
          </text>
          <Readout x={228} y={248} v={b1} />
        </g>,
      )}

      {part(
        "M1",
        [790, 268, 160, 130],
        <g>
          <path className="shaft" d="M800 338h22" />
          <rect
            className="motor"
            x="820"
            y="278"
            width="120"
            height="104"
            rx="10"
          />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <path key={i} className="fin" d={`M832 ${292 + i * 15}h96`} />
          ))}
          <circle className="hub" cx="880" cy="330" r="26" />
          <g className="rotor">
            <path d="M880 310v40M860 330h40" />
          </g>
          <text className="tag" x="880" y="336" textAnchor="middle">
            M1
          </text>
          <text className="sub" x="880" y="404" textAnchor="middle">
            ПРИВОД
          </text>
        </g>,
      )}
    </svg>
  );
}
