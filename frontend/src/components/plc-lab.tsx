import { useState, type ReactNode } from "react";
import { Activity, Monitor, ScanEye } from "lucide-react";
import type { Observation } from "@/lib/interview";
import { Button } from "./ui/button";

type Props = {
  events: Observation[];
  disabled: boolean;
  perform: (action: string, component: string) => void;
};
const points = ["B1", "I0.0", "Q0.0"];
const names: Record<string, string> = {
  B1: "Датчик",
  START: "Кнопка",
  PLC: "Контроллер",
  BELT: "Конвейер",
  M1: "Двигатель",
  "I0.0": "Вход",
  "Q0.0": "Выход",
};
function Diagram({ perform, disabled, events }: Props) {
  const values = Object.fromEntries(
    events
      .filter((e) => e.action === "measure")
      .map((e) => [e.component, e.result.value]),
  );
  function part(id: string, children: ReactNode) {
    const click = () => {
      if (!disabled) perform("inspect", id);
    };
    return (
      <g
        key={id}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label={"Осмотреть " + names[id] + " " + id}
        className={
          disabled
            ? ""
            : "cursor-pointer hover:brightness-125 focus:brightness-125"
        }
        onClick={click}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            click();
          }
        }}
      >
        <title>
          {names[id]} · {id}
        </title>
        {children}
      </g>
    );
  }
  const read = (k: string, x: number, y: number) => (
    <g transform={"translate(" + x + " " + y + ")"}>
      <rect width="34" height="25" rx="4" fill="#0b1824" />
      <text
        x="17"
        y="18"
        fontSize="17"
        textAnchor="middle"
        fill={
          values[k] === 1 ? "#64f6cf" : values[k] === 0 ? "#fff" : "#94aebe"
        }
      >
        {values[k] ?? "–"}
      </text>
    </g>
  );
  return (
    <svg
      viewBox="0 0 600 310"
      className="block w-full rounded-lg bg-[#142639] font-mono font-semibold text-[#d6e7f2]"
      fill="currentColor"
      fontSize="15"
      aria-label="Схема конвейера"
    >
      <defs>
        <pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".85" fill="#44617c" />
        </pattern>
        <linearGradient id="steel" x2="0" y2="1">
          <stop stopColor="#aac2d2" />
          <stop offset=".47" stopColor="#6c8da9" />
          <stop offset="1" stopColor="#355570" />
        </linearGradient>
        <linearGradient id="cab" x2="0" y2="1">
          <stop stopColor="#49647c" />
          <stop offset="1" stopColor="#2b445b" />
        </linearGradient>
      </defs>
      <rect width="600" height="310" fill="url(#grid)" />
      <g fill="none" stroke="#64cbbd" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M100 183V132H237V110M433 90H512V209M120 61H180" />
        <path d="m231 117 6 -7 6 7m263 83 6 7 6 -7m-345 -145 7 6-7 6" />
      </g>
      {part(
        "START",
        <>
          <rect
            x="38"
            y="20"
            width="82"
            height="86"
            rx="7"
            fill="url(#cab)"
            stroke="#6e899e"
          />
          <circle cx="79" cy="54" r="24" fill="#142635" stroke="#99b0be" />
          <circle cx="79" cy="54" r="17" fill="#118379" stroke="#6be6cc" />
          <path d="m75 46 12 8-12 8Z" fill="#d1ffef" />
          <text x="79" y="96" textAnchor="middle">
            START
          </text>
        </>,
      )}
      {part(
        "PLC",
        <>
          <rect
            x="180"
            y="16"
            width="254"
            height="95"
            rx="7"
            fill="url(#cab)"
            stroke="#849db2"
          />
          <rect x="192" y="24" width="229" height="32" rx="3" fill="#1b3449" />
          <text x="205" y="46">
            PLC · 01
          </text>
          {Array.from({ length: 11 }, (_, i) => (
            <path key={i} d={"M" + (332 + i * 7) + " 32v15"} stroke="#5e7c95" />
          ))}
        </>,
      )}
      {points.slice(1).map((point, i) =>
        part(
          point,
          <g transform={"translate(" + (192 + 118 * i) + " 64)"}>
            <rect width="111" height="38" rx="3" fill="#1d374e" />
            <text x="10" y="25" fontSize="17">
              {point}
            </text>
            {read(point, 68, 6)}
          </g>,
        ),
      )}
      {part(
        "B1",
        <>
          <rect
            x="46"
            y="153"
            width="105"
            height="49"
            rx="5"
            fill="url(#cab)"
            stroke="#89a4ba"
          />
          <text x="57" y="184" fontSize="18">
            B1
          </text>
          {read("B1", 94, 165)}
          <rect x="137" y="158" width="14" height="39" rx="2" fill="#78dfd0" />
          <path d="M151 177h57" stroke="#78dfd0" strokeDasharray="4 4" />
          <path d="M73 202v25h48v-25" fill="#648097" />
        </>,
      )}
      {part(
        "BELT",
        <>
          <path d="M85 251v34h30v-34m267 0v34h30v-34" fill="#66849e" />
          <rect
            x="46"
            y="223"
            width="417"
            height="45"
            rx="22"
            fill="#243a50"
            stroke="#9cb4c8"
            strokeWidth="4"
          />
          {Array.from({ length: 13 }, (_, i) => (
            <g key={i}>
              <circle cx={70 + 30.6 * i} cy="245" r="12" fill="url(#steel)" />
              <circle cx={70 + 30.6 * i} cy="245" r="4" fill="#29445b" />
            </g>
          ))}
          <path d="M208 222v-59h97v59Z" fill="#dba865" />
          <path d="M208 163l14-12h96l-13 12Z" fill="#f6d198" />
          <path d="M305 163l13-12v56l-13 15Z" fill="#a87749" />
          <path d="M247 185v-22l14-12h18l-14 12v22Z" fill="#ffdfa3" />
          <text x="202" y="292">
            КОНВЕЙЕР
          </text>
        </>,
      )}
      {part(
        "M1",
        <>
          <path d="M451 244h62" stroke="#c1d3e1" strokeWidth="9" />
          <rect
            x="476"
            y="209"
            width="88"
            height="68"
            rx="13"
            fill="url(#steel)"
            stroke="#afc9db"
          />
          <rect x="484" y="218" width="73" height="48" rx="7" fill="#294a66" />
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={"M490 " + (224 + 9 * i) + "h60"}
              stroke="#688da8"
            />
          ))}
          <circle cx="520" cy="242" r="20" fill="#142638" stroke="#a8c3d4" />
          <text x="520" textAnchor="middle" y="248" fontSize="18">
            M1
          </text>
          <text x="520" textAnchor="middle" y="298">
            ПРИВОД
          </text>
        </>,
      )}
    </svg>
  );
}

export function Lab(props: Props) {
  const { events, disabled, perform } = props;
  const [hidden, hide] = useState(false);
  const monitor = events.some((e) => e.action === "monitor") && !hidden;
  const last = events.at(-1);
  const value = (key: string) =>
    events.find((e) => e.action === "measure" && e.component === key)?.result
      .value;
  return (
    <section className="panel grid gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Стенд конвейера</h2>
        <span className="flex items-center gap-1 text-xs text-slate-500">
          <ScanEye size={16} />
          Нажмите на узел для осмотра
        </span>
      </div>
      <Diagram {...props} />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={disabled}
          variant="outline"
          onClick={() => perform("start", "START")}
        >
          Проверить START
        </Button>
        <Button
          size="sm"
          disabled={disabled && !monitor}
          variant="outline"
          onClick={() => {
            if (!monitor) perform("monitor", "PLC");
            hide(monitor);
          }}
        >
          <Monitor />
          {monitor ? "Скрыть монитор" : "Монитор ПЛК"}
        </Button>
      </div>
      {monitor && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-800 p-2 font-mono text-xs text-white">
          PLC · RUN{" "}
          {points.slice(1).map((k) => (
            <button
              key={k}
              disabled={disabled}
              className="rounded bg-slate-700 p-2 text-teal-200"
              onClick={() => perform("measure", k)}
            >
              ↻ {k} = {value(k) ?? "—"}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <b className="mr-auto flex items-center gap-2 text-sm">
          <Activity className="text-primary" size={17} />
          Прибор
        </b>
        {points.map((k) => (
          <Button
            size="sm"
            aria-label={"Измерить " + k}
            disabled={disabled}
            variant="outline"
            key={k}
            onClick={() => perform("measure", k)}
          >
            {k}{" "}
            <span className="rounded bg-teal-50 px-1 font-mono text-primary">
              {value(k) ?? "—"}
            </span>
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        Сравнить
        {points.slice(1).map((k, i) => (
          <Button
            key={k}
            size="xs"
            variant="outline"
            disabled={disabled || value(points[i]) == null || value(k) == null}
            onClick={() => perform("compare", k)}
          >
            {points[i]} ↔ {k}
          </Button>
        ))}
      </div>
      <p
        role="status"
        className="rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-900"
      >
        {last
          ? "№ " + last.position + " · " + last.result.text
          : "После гипотезы измерьте сигналы прибором."}
      </p>
      <details className="text-xs text-slate-500">
        <summary className="cursor-pointer">
          Логика и ограничения учебной модели
        </summary>
        <p className="mt-2">
          Q0.0 = START И I0.0. Движение возможно при активном Q0.0 и исправном
          приводе. START удерживается. Сигналы дискретные, без задержек, защит и
          переходных процессов. Определяется только участок отказа.
        </p>
      </details>
    </section>
  );
}
