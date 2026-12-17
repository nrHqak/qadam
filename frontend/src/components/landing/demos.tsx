"use client";
import { useState } from "react";
import { Stand } from "../stand";

/*
  Self-contained demonstrations for the public page. They run without an
  account and without the API; the fault and figures are fixed in advance.
*/

const truth: Record<string, number> = { B1: 1, "I0.0": 0, "Q0.0": 0 };
const inspectText: Record<string, string> = {
  START: "Кнопка удерживается, команда START активна.",
  PLC: "Контроллер в режиме RUN, ошибок нет.",
  "I0.0": "Индикатор входа I0.0 не горит.",
  "Q0.0": "Индикатор выхода Q0.0 не горит.",
  B1: "Объект перед датчиком, индикатор датчика горит.",
  BELT: "Лента неподвижна, механических препятствий нет.",
  M1: "Привод без питания, вал не вращается.",
};
const zones = [
  ["sensor", "Формирование сигнала B1"],
  ["link", "Передача сигнала или вход ПЛК"],
  ["drive", "Исполнительный участок"],
] as const;

export function LabDemo() {
  const [values, set] = useState<Record<string, number | undefined>>({});
  const [log, write] = useState("Нажмите на узел стенда или измерьте точку.");
  const [focus, setFocus] = useState<string>();
  const [zone, pick] = useState("");
  function measure(k: string) {
    set((v) => ({ ...v, [k]: truth[k] }));
    setFocus(k);
    write(`Измерение: ${k} = ${truth[k]}`);
  }
  const both = values["B1"] != null && values["I0.0"] != null;
  return (
    <div className="lab-demo">
      <div className="board">
        <div className="stand-scroll">
          <Stand
            values={values}
            disabled={false}
            focus={focus}
            inspect={(id) => {
              setFocus(id);
              write("Осмотр " + id + ": " + inspectText[id]);
            }}
          />
        </div>
        <p className="lab-log" role="status">
          {log}
        </p>
      </div>
      <aside aria-label="Приборы демонстрации">
        <h4>Мультиметр</h4>
        {["B1", "I0.0", "Q0.0"].map((k) => (
          <button key={k} className="probe" onClick={() => measure(k)}>
            Измерить {k}
            <span className="val" data-v={values[k] ?? "none"}>
              {values[k] ?? "—"}
            </span>
          </button>
        ))}
        <h4>Где отказ?</h4>
        <div className="zones">
          {zones.map(([k, label]) => (
            <button key={k} aria-pressed={zone === k} onClick={() => pick(k)}>
              {label}
            </button>
          ))}
        </div>
        {zone && (
          <p className="verdict" role="status">
            {!both
              ? "Сначала измерьте B1 и I0.0: без пары измерений вывод остаётся догадкой."
              : zone === "link"
                ? "Верно. B1 = 1, а I0.0 = 0: сигнал теряется между датчиком и входом. В собеседовании за это даётся 30 баллов при ссылке на оба измерения."
                : "Измерения говорят об ином: датчик выдаёт 1, а вход контроллера видит 0."}
          </p>
        )}
        <button
          className="text-left text-xs text-[#9fb8ad] underline underline-offset-4"
          onClick={() => {
            set({});
            pick("");
            setFocus(undefined);
            write("Нажмите на узел стенда или измерьте точку.");
          }}
        >
          Сбросить стенд
        </button>
      </aside>
    </div>
  );
}

export function HoursDemo() {
  const [cut, setCut] = useState(4);
  const need = 4;
  const ok = cut >= need;
  const practice = 16 - Math.min(cut, need);
  const rows = [
    ["Теория", 52, 52, "защищена"],
    ["Практика", 16, ok ? practice : 16, `можно сократить на ${cut} ч`],
    ["Новая практическая работа", 0, ok ? 4 : 0, "+4 ч"],
    ["Аттестация", 4, 4, "защищена"],
  ] as const;
  const total = rows.reduce((n, r) => n + r[2], 0);
  return (
    <div className="mini">
      <div className="bar">
        <b>Часы модуля «Контроллеры»</b>
        <span>Бюджет 72 ч</span>
      </div>
      <div className="pad grid gap-4">
        <label className="grid gap-2 text-[13px]">
          <span className="flex justify-between">
            Допустимое сокращение прежней практики
            <b className="num">{cut} ч</b>
          </span>
          <input
            className="range"
            type="range"
            min={0}
            max={6}
            value={cut}
            onChange={(e) => setCut(Number(e.target.value))}
          />
        </label>
        <table>
          <thead>
            <tr>
              <th>Тема</th>
              <th className="text-right">Было</th>
              <th className="text-right">Стало</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([t, before, after, note]) => (
              <tr key={t}>
                <td>
                  {t}
                  <span className="block text-xs text-slate-500">{note}</span>
                </td>
                <td className="num text-right">{before}</td>
                <td
                  className={
                    "num text-right " +
                    (after > before
                      ? "text-teal-600"
                      : after < before
                        ? "text-clay"
                        : "")
                  }
                >
                  {after}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={"note " + (ok ? "good" : "bad")} role="status">
          {ok
            ? `Ограничения выполнены: ${total} ч из 72, практики ${practice + 4} ч.`
            : `Нехватка ${need - cut} ч: защищённые темы не сокращаются, а практику можно уменьшить только на ${cut} ч. Согласование заблокировано.`}
        </p>
      </div>
    </div>
  );
}

const heat = {
  modules: ["Контроллеры", "Монтаж"],
  rows: [
    {
      skill: "Диагностика ПЛК",
      cells: [1, null],
      market: "Диагностика ПЛК.",
      program: "РО 1.1 · Критерии оценивания: выполнена диагностика ПЛК",
      level: "100% · практика и критерий одного результата обучения",
    },
    {
      skill: "Подключение ПЛК",
      cells: [null, 0.5],
      market: "Подключение ПЛК.",
      program: "РО 2.1: Подключение ПЛК",
      level: "50% · метод изучается, практики нет",
    },
    {
      skill: "Обслуживание ПЛК",
      cells: [0.25, null],
      market: "Обслуживание ПЛК.",
      program: "Модуль 1: Контроллеры · тема",
      level: "25% · упоминание в теме",
    },
    {
      skill: "Программирование ПЛК",
      cells: [0, 0],
      market: "Программирование PLC.",
      program: "Совпадений в подтверждённом полном комплекте нет",
      level: "0% · отсутствует",
    },
  ],
};
export function HeatDemo() {
  const [at, pick] = useState(0);
  const r = heat.rows[at];
  return (
    <div className="mini">
      <div className="bar">
        <b>Покрытие по модулям</b>
        <span>Учебный пример</span>
      </div>
      <table className="heat">
        <thead>
          <tr>
            <th>Компетенция</th>
            {heat.modules.map((m) => (
              <th key={m}>{m}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {heat.rows.map((row, i) => (
            <tr
              key={row.skill}
              className="row"
              aria-selected={i === at}
              onClick={() => pick(i)}
            >
              <td>
                <button className="text-left" onClick={() => pick(i)}>
                  {row.skill}
                </button>
              </td>
              {row.cells.map((v, j) => (
                <td key={j} className="cell">
                  <span
                    className={
                      "swatch " +
                      (v == null ? "lv-none" : "lv-" + Math.round(v * 100))
                    }
                  >
                    {v == null ? "—" : Math.round(v * 100) + "%"}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pad grid gap-2 border-t" aria-live="polite">
        <blockquote className="quote">
          «{r.market}»<small>Вакансия · требования</small>
        </blockquote>
        <blockquote className="quote program">
          {r.program}
          <small>Программа · {r.level}</small>
        </blockquote>
      </div>
    </div>
  );
}
