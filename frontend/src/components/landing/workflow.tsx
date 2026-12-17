"use client";
import { useState } from "react";

/*
  One worked scenario from the product documentation, shown step by step.
  Every figure here comes from the documented training example.
*/
const steps = [
  {
    key: "jobs",
    title: "Вакансии",
    head: "Карточка попадает в выборку проекта",
    text: "Методист импортирует вакансии из файла, по ссылке Enbek.kz или вставляет текст. До сохранения видно, какие записи новые, а какие повторяют уже загруженные.",
    facts: [
      "Дубли ищутся по источнику и внешнему ID, URL и хешу текста",
      "Исходный текст хранится, чтобы цитаты можно было сверить",
      "Фильтры выборки: регион, период, профессия, квалификация, опыт",
    ],
  },
  {
    key: "gap",
    title: "Дефицит навыка",
    head: "Спрос сравнивается с покрытием программы",
    text: "Из текста вакансии выделяются обязательные навыки с точной цитатой. Затем Qadam ищет их в модулях и результатах обучения и оценивает глубину покрытия.",
    facts: [
      "Спрос — доля уникальных вакансий с навыком",
      "Приоритет = спрос × (1 − покрытие) × 100",
      "Методист подтверждает или исправляет каждое сопоставление",
    ],
  },
  {
    key: "change",
    title: "Обновление программы",
    head: "Изменение собирается из подтверждённого дефицита",
    text: "Черновик добавляет практическую работу в модуль. Часы перераспределяются с учётом минимумов и защищённых тем, а прогноз пересчитывается на той же выборке.",
    facts: [
      "Защищённые темы не сокращаются",
      "До утверждения действующая программа не меняется",
      "Утверждённая версия выгружается в DOCX",
    ],
  },
  {
    key: "interview",
    title: "Практическое собеседование",
    head: "Навык проверяется на стенде",
    text: "Практическая работа из утверждённой версии становится собеседованием. Студент выдвигает гипотезу, измеряет сигналы и указывает участок отказа.",
    facts: [
      "Измерения открываются только по запросу",
      "Подсказки записываются в диалог",
      "Повторная попытка получает другую неисправность",
    ],
  },
  {
    key: "score",
    title: "Оценка",
    head: "Балл раскладывается до действий и ответов",
    text: "Измерения и локализация оцениваются по действиям на стенде. Аргументацию проверяет преподаватель, каждая оценка ссылается на наблюдения и реплики.",
    facts: [
      "75 баллов проверяются автоматически",
      "До 25 баллов за аргументацию ставит преподаватель",
      "Самостоятельность учитывает число подсказок",
    ],
  },
] as const;

function Screen({ step }: { step: (typeof steps)[number]["key"] }) {
  if (step === "jobs")
    return (
      <div className="mini">
        <div className="bar">
          <b>Предпросмотр импорта</b>
          <span>3 строки</span>
        </div>
        <table>
          <tbody>
            {[
              ["Техник по автоматизации", "Атырауская область", "new", "Новая"],
              ["Инженер КИПиА", "Атырауская область", "duplicate", "Дубликат"],
              [
                "Инженер по автоматизации",
                "Кызылординская область",
                "review",
                "Возможный дубль",
              ],
            ].map(([t, r, cls, label]) => (
              <tr key={t}>
                <td>
                  {t}
                  <span className="block text-xs text-slate-500">{r}</span>
                </td>
                <td className="text-right">
                  <span className={"tag " + cls}>{label}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pad border-t">
          <div className="field-label">Исходный текст</div>
          <p className="doc">
            Требования: <mark>Диагностика ПЛК.</mark>{" "}
            <mark>Подключение ПЛК.</mark>
          </p>
        </div>
      </div>
    );
  if (step === "gap")
    return (
      <div className="mini">
        <div className="bar">
          <b>Матрица компетенций</b>
          <span>
            Индекс соответствия <b>25%</b>
          </span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Компетенция</th>
              <th>Спрос</th>
              <th>Покрытие</th>
              <th className="text-right">Приоритет</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["Диагностика ПЛК", 1, 0, "100"],
              ["Подключение ПЛК", 1, 0.5, "50"],
            ].map(([n, d, c, g]) => (
              <tr key={n as string}>
                <td>{n}</td>
                <td>
                  <span className="meter">
                    <i>
                      <b style={{ width: Number(d) * 100 + "%" }} />
                    </i>
                    {Number(d) * 100}%
                  </span>
                </td>
                <td>
                  <span className="meter cover">
                    <i>
                      <b style={{ width: Number(c) * 100 + "%" }} />
                    </i>
                    {Number(c) * 100}%
                  </span>
                </td>
                <td className="text-right">
                  <span className="gap-score critical">{g}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="pad border-t text-xs text-slate-500">
          Подключение изучается как метод (50%). Диагностики в подтверждённом
          полном комплекте нет (0%).
        </p>
      </div>
    );
  if (step === "change")
    return (
      <div className="mini">
        <div className="bar">
          <b>Модуль «Контроллеры» · 72 ч</b>
          <span className="status-steps">
            <span className="done">Черновик</span>
            <i />
            <span className="now">На согласовании</span>
            <i />
            <span>Утверждено</span>
          </span>
        </div>
        <div className="pad grid gap-3">
          {[
            ["Было", [52, 16, 0, 4]],
            ["Стало", [52, 12, 4, 4]],
          ].map(([label, h]) => {
            const [t, p, add, a] = h as number[];
            return (
              <div
                key={label as string}
                className="grid grid-cols-[52px_minmax(0,1fr)_44px] items-center gap-2 text-xs"
              >
                <span className="text-slate-500">{label}</span>
                <div className="hourbar">
                  <span
                    className="theory"
                    style={{ width: (t / 72) * 100 + "%" }}
                  />
                  <span
                    className="practice"
                    style={{ width: (p / 72) * 100 + "%" }}
                  />
                  {add > 0 && (
                    <span
                      className="added"
                      style={{ width: (add / 72) * 100 + "%" }}
                    />
                  )}
                  <span
                    className="assessment"
                    style={{ width: (a / 72) * 100 + "%" }}
                  />
                </div>
                <span className="num text-right">72 ч</span>
              </div>
            );
          })}
          <div className="legend">
            <span>
              <i className="hourbar-key theory" />
              Теория 52
            </span>
            <span>
              <i className="hourbar-key practice" />
              Практика 16 → 12
            </span>
            <span>
              <i className="hourbar-key added" />
              Новая работа +4
            </span>
            <span>
              <i className="hourbar-key assessment" />
              Аттестация 4
            </span>
          </div>
          <div className="diff">
            <div className="before">
              <h4>Было</h4>
              <p>РО 1.1: Подключение ПЛК</p>
            </div>
            <div className="after">
              <h4>Предлагается</h4>
              <ins>Практическая работа: диагностика остановки конвейера</ins>
            </div>
          </div>
          <p className="text-[13px]">
            Прогноз индекса <b>25% → 75%</b>
          </p>
        </div>
      </div>
    );
  if (step === "interview")
    return (
      <div className="mini">
        <div className="bar">
          <b>Остановка учебного конвейера</b>
          <span>Этап 3 из 6 · Исследование</span>
        </div>
        <div className="chat">
          <div className="msg them">
            <span className="who">Интервьюер · 1</span>
            Объект перед B1, команда START удерживается, конвейер не
            запускается. Готовы исследовать стенд?
          </div>
          <div className="msg own">
            <span className="who">Ответ · 2</span>
            Проверю, доходит ли сигнал датчика до входа контроллера.
          </div>
          <div className="msg them">
            <span className="who">Интервьюер · 3</span>
            Какие две точки нужно сравнить, чтобы подтвердить гипотезу?
          </div>
        </div>
        <div className="lab-log">№ 1 · B1 = 1 · № 2 · I0.0 = 0</div>
      </div>
    );
  return (
    <div className="mini">
      <div className="bar">
        <b>Предварительный результат</b>
        <span className="tag warn">Аргументация ждёт преподавателя</span>
      </div>
      <div className="pad">
        <div className="report-score">75 из 75 баллов</div>
        <p className="text-xs text-slate-500">
          Проверена практическая часть · максимум за попытку 100
        </p>
      </div>
      <table>
        <tbody>
          {[
            ["Измерения", "30 / 30", "B1, I0.0, Q0.0"],
            ["Локализация", "30 / 30", "Наблюдения № 3, № 4"],
            ["Аргументация", "— / 25", "Ждёт преподавателя"],
            ["Новая ситуация", "15 / 15", "Реплика № 9"],
          ].map(([k, v, ref]) => (
            <tr key={k}>
              <td>{k}</td>
              <td className="text-xs text-slate-500">{ref}</td>
              <td className="num text-right">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Workflow() {
  const [at, go] = useState(0);
  const s = steps[at];
  return (
    <div>
      <div className="flow-tabs" role="tablist" aria-label="Шаги сценария">
        {steps.map((x, i) => (
          <button
            key={x.key}
            role="tab"
            id={"flow-tab-" + x.key}
            aria-selected={i === at}
            aria-controls="flow-panel"
            tabIndex={i === at ? 0 : -1}
            onClick={() => go(i)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                const next =
                  (i + (e.key === "ArrowRight" ? 1 : steps.length - 1)) %
                  steps.length;
                go(next);
                document.getElementById("flow-tab-" + steps[next].key)?.focus();
              }
            }}
          >
            <span className="n">{String(i + 1).padStart(2, "0")}</span>
            <span className="t">{x.title}</span>
          </button>
        ))}
      </div>
      <div
        className="flow-panel"
        role="tabpanel"
        id="flow-panel"
        aria-labelledby={"flow-tab-" + s.key}
        key={s.key}
      >
        <div>
          <h3>{s.head}</h3>
          <p>{s.text}</p>
          <ul className="facts">
            {s.facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        <Screen step={s.key} />
      </div>
    </div>
  );
}
