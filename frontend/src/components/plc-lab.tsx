import { useState } from "react";
import {
  Activity,
  GitCompareArrows,
  Monitor,
  Power,
  ScanEye,
} from "lucide-react";
import type { Observation } from "@/lib/interview";
import { Stand } from "./stand";

type Props = {
  events: Observation[];
  disabled: boolean;
  perform: (action: string, component: string) => void;
};
const points = ["B1", "I0.0", "Q0.0"];

/** Latest measured value per point; unmeasured points stay undefined. */
export function readings(events: Observation[]) {
  const values: Record<string, number | undefined> = {};
  for (const e of events)
    if (e.action === "measure") values[e.component] = e.result.value;
  return values;
}

export function LabStand({ events, disabled, perform }: Props) {
  const last = events.at(-1);
  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <h2>Стенд конвейера</h2>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <ScanEye size={15} />
          {disabled
            ? "Стенд откроется после гипотезы"
            : "Нажмите на узел, чтобы осмотреть его"}
        </span>
      </div>
      <div className="stand-scroll">
        <Stand
          values={readings(events)}
          disabled={disabled}
          inspect={(id) => perform("inspect", id)}
          focus={last?.component}
        />
      </div>
      <p role="status" className="lab-status">
        {last ? (
          <>
            <span className="mono">№ {last.position}</span>
            {last.result.text}
          </>
        ) : (
          "После гипотезы измерьте сигналы прибором."
        )}
      </p>
    </section>
  );
}

export function Instruments({ events, disabled, perform }: Props) {
  const [hidden, hide] = useState(false);
  const monitor = events.some((e) => e.action === "monitor") && !hidden;
  const values = readings(events);
  return (
    <section className="panel">
      <div className="instruments">
        <div>
          <h3>
            <Activity />
            Прибор
          </h3>
          {points.map((k) => (
            <button
              key={k}
              className="probe"
              aria-label={"Измерить " + k}
              disabled={disabled}
              onClick={() => perform("measure", k)}
            >
              {k}
              <span className="val" data-v={values[k] ?? "none"}>
                {values[k] ?? "—"}
              </span>
            </button>
          ))}
        </div>
        <div>
          <h3>
            <Monitor />
            Контроллер
          </h3>
          <button
            className="probe font-sans"
            disabled={disabled && !monitor}
            onClick={() => {
              if (!monitor) perform("monitor", "PLC");
              hide(monitor);
            }}
          >
            {monitor ? "Скрыть монитор" : "Монитор ПЛК"}
          </button>
          {monitor &&
            points.slice(1).map((k) => (
              <button
                key={k}
                disabled={disabled}
                className="probe"
                onClick={() => perform("measure", k)}
              >
                ↻ {k}
                <span className="val" data-v={values[k] ?? "none"}>
                  {values[k] ?? "—"}
                </span>
              </button>
            ))}
          {!monitor && (
            <p className="text-xs text-slate-500">
              Монитор показывает каналы контроллера по запросу.
            </p>
          )}
        </div>
        <div>
          <h3>
            <GitCompareArrows />
            Проверки
          </h3>
          <button
            className="probe font-sans"
            disabled={disabled}
            onClick={() => perform("start", "START")}
          >
            <span className="flex items-center gap-2">
              <Power size={14} />
              Проверить START
            </span>
          </button>
          {points.slice(1).map((k, i) => (
            <button
              key={k}
              className="probe"
              disabled={
                disabled || values[points[i]] == null || values[k] == null
              }
              onClick={() => perform("compare", k)}
            >
              {points[i]} ↔ {k}
            </button>
          ))}
        </div>
      </div>
      <details className="border-t px-4 py-2.5 text-xs text-slate-600">
        <summary className="cursor-pointer">
          Логика и ограничения учебной модели
        </summary>
        <p className="mt-2 max-w-3xl">
          Q0.0 = START И I0.0. Движение возможно при активном Q0.0 и исправном
          приводе. START удерживается. Сигналы дискретные, без задержек, защит и
          переходных процессов. Определяется только участок отказа.
        </p>
      </details>
    </section>
  );
}
