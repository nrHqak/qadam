import { Input } from "./ui/input";
import { Button } from "./ui/button";
import {
  categories,
  keys,
  kinds,
  type Plan,
  type Topic,
  type Content,
  type Category,
  type Forecast,
  type Detail,
} from "@/lib/curriculum";
import type { Unit } from "@/lib/api";
type Edit = { p: Plan; patch: (part: Partial<Plan>) => void };
function Numeric({
  value,
  set,
  name,
  max = 1000000,
  min = 0,
}: {
  value: number | null;
  set: (n: number | null) => void;
  name: string;
  max?: number;
  min?: number;
}) {
  return (
    <Input
      aria-label={name}
      className="min-w-[64px] px-2"
      type="number"
      value={value ?? ""}
      placeholder="—"
      min={min}
      max={max}
      onChange={(e) =>
        set(e.target.value === "" ? null : Number(e.target.value))
      }
    />
  );
}
export function Hours({ p, patch, optimize }: { optimize: () => void } & Edit) {
  const c = p.content;
  function update(i: number, part: Partial<Topic>) {
    patch({
      topics: p.topics.map((t, n) => (i === n ? { ...t, ...part } : t)),
    });
  }
  return (
    <div className="grid gap-4">
      <h2>Бюджет исходного модуля</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          Общий бюджет, ч
          <Numeric
            name="Общий бюджет"
            value={p.budget}
            set={(budget) => patch({ budget })}
          />
        </label>
        <label>
          Доступная практика, ч
          <Numeric
            name="Доступная практика"
            value={p.practice_cap}
            set={(practice_cap) => patch({ practice_cap })}
          />
        </label>
        <label>
          Приоритет навыка от 1 до 5
          <Numeric
            name="Приоритет навыка"
            value={p.priority}
            min={1}
            max={5}
            set={(v) => patch({ priority: v ?? 1 })}
          />
        </label>
      </div>
      <h2>Часы для изменения</h2>
      <div className="grid grid-cols-3 gap-3">
        {keys.map((k) => (
          <label key={k}>
            {categories[k]}
            <Numeric
              name={"Добавить · " + categories[k]}
              value={c[`${k}_hours`]}
              set={(v) => patch({ content: { ...c, [k + "_hours"]: v ?? 0 } })}
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Ограничения по темам</h2>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            patch({
              topics: [
                ...p.topics,
                {
                  title: "",
                  category: "theory",
                  before: 0,
                  after: 0,
                  protected: false,
                  mandatory: false,
                  minimum: null,
                  max_cut: null,
                  priority: 3,
                },
              ],
            })
          }
        >
          Добавить строку
        </Button>
      </div>
      <p className="text-sm text-slate-500">
        Разделите исходные часы на темы при необходимости. Укажите минимум и
        максимальное сокращение для каждой строки. Приоритет 5 — наивысший.
        Сначала сокращаются темы с меньшим приоритетом.
      </p>
      <div className="min-w-0 overflow-auto">
        <table>
          <thead>
            <tr>
              {[
                "Тема",
                "Вид",
                "Было",
                "Стало",
                "Мин.",
                "Макс. −",
                "Приоритет",
                "Обяз.",
                "Защита",
                "",
              ].map((s) => (
                <th key={s} className="px-1">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.topics.map((t, i) => (
              <tr key={i} className="cursor-default">
                <td className="min-w-44 px-1">
                  <Input
                    aria-label={"Тема " + (i + 1)}
                    value={t.title}
                    onChange={(e) => update(i, { title: e.target.value })}
                  />
                </td>
                <td className="px-1">
                  <select
                    aria-label={"Вид " + (i + 1)}
                    className="px-1"
                    value={t.category}
                    onChange={(e) =>
                      update(i, { category: e.target.value as Category })
                    }
                  >
                    {keys.map((k) => (
                      <option key={k} value={k}>
                        {categories[k]}
                      </option>
                    ))}
                  </select>
                </td>
                {(
                  ["before", "after", "minimum", "max_cut", "priority"] as const
                ).map((k, j) => (
                  <td key={k} className="px-1">
                    <Numeric
                      name={
                        [
                          "Было",
                          "Стало",
                          "Минимум",
                          "Максимальное сокращение",
                          "Приоритет",
                        ][j] +
                        " " +
                        (i + 1)
                      }
                      min={k === "priority" ? 1 : 0}
                      max={k === "priority" ? 5 : 1000000}
                      value={t[k]}
                      set={(v) =>
                        update(i, { [k]: v ?? (j === 2 || j === 3 ? null : 0) })
                      }
                    />
                  </td>
                ))}
                {(["mandatory", "protected"] as const).map((k) => (
                  <td key={k} className="px-1 text-center">
                    <input
                      type="checkbox"
                      aria-label={
                        (k === "mandatory" ? "Обязательная" : "Защищённая") +
                        " " +
                        (i + 1)
                      }
                      checked={t[k]}
                      onChange={(e) => update(i, { [k]: e.target.checked })}
                    />
                  </td>
                ))}
                <td className="px-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={
                      t.protected || t.mandatory || p.topics.length === 1
                    }
                    onClick={() =>
                      patch({ topics: p.topics.filter((_, j) => j !== i) })
                    }
                    aria-label={"Удалить строку " + (i + 1)}
                  >
                    ×
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          Было {p.topics.reduce((n, t) => n + t.before, 0)} ч · Стало{" "}
          {p.topics.reduce((n, t) => n + t.after, 0) +
            keys.reduce((n, k) => n + c[`${k}_hours`], 0)}{" "}
          ч
        </span>
        <Button onClick={optimize}>Подобрать распределение</Button>
      </div>
    </div>
  );
}

export function Editor({
  p,
  patch,
  module,
  basis,
}: Edit & { module: Unit; basis: Detail["basis"] }) {
  const c = p.content;
  const change = (edits: Partial<Content>) =>
    patch({ content: { ...c, ...edits } });
  function area(
    key:
      | "rationale"
      | "outcome"
      | "theory"
      | "practice_plan"
      | "assignment"
      | "criteria",
    label: string,
  ) {
    return (
      <label>
        {label}
        <textarea
          rows={3}
          value={c[key]}
          maxLength={2000}
          onChange={(e) => change({ [key]: e.target.value })}
        />
      </label>
    );
  }
  const practice = ["practice", "criteria", "new_module"].includes(p.kind);
  return (
    <div className="grid gap-4">
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <label>
          Вид изменения
          <select
            value={p.kind}
            onChange={(e) =>
              patch({ kind: e.target.value as Plan["kind"], outcome_id: null })
            }
          >
            {Object.entries(kinds).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {p.kind === "new_module" ? "Название нового модуля" : "Название темы"}
          <Input
            value={c.topic}
            maxLength={250}
            onChange={(e) => change({ topic: e.target.value })}
          />
        </label>
        {(p.kind === "practice" || p.kind === "criteria") && (
          <label>
            Результат в модуле
            <select
              value={p.outcome_id ?? ""}
              onChange={(e) => patch({ outcome_id: e.target.value || null })}
            >
              <option value="">
                {p.kind === "practice"
                  ? "Создать результат"
                  : "Выберите результат"}
              </option>
              {module.outcomes
                .filter((o) => p.kind !== "criteria" || o.practical_tasks)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.description}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label>
          Квалификация
          <Input
            value={p.qualification ?? ""}
            maxLength={250}
            onChange={(e) =>
              patch({ qualification: e.target.value, qualified: false })
            }
          />
        </label>
      </div>
      <label className="flex items-center">
        <input
          type="checkbox"
          checked={p.qualified}
          onChange={(e) => patch({ qualified: e.target.checked })}
        />
        Изменение соответствует квалификации программы
      </label>
      {area("rationale", "Обоснование")}
      {!["hours", "criteria"].includes(p.kind) && (
        <>
          {p.kind !== "topic" &&
            area("outcome", "Предлагаемый результат обучения")}
          {area("theory", "План теоретического занятия")}
        </>
      )}
      {practice && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {area("practice_plan", "План практического занятия")}
            {p.kind !== "criteria" &&
              area("assignment", "Практическое задание")}
            {area("criteria", "Критерии оценивания")}
            <label>
              Оборудование, по одному на строку
              <textarea
                value={c.equipment.join("\n")}
                rows={3}
                onChange={(e) =>
                  patch({
                    content: { ...c, equipment: e.target.value.split("\n") },
                    equipped: false,
                  })
                }
              />
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Заявленные ресурсы ·{" "}
            {basis.available_equipment.join(", ") || "перечень не указан"}
          </p>
          <label className="flex items-center">
            <input
              type="checkbox"
              checked={p.equipped}
              onChange={(e) => patch({ equipped: e.target.checked })}
            />
            Проверил доступность перечисленного оборудования
          </label>
          <label>
            Ожидаемые действия, по одному на строку
            <textarea
              rows={3}
              value={c.actions.join("\n")}
              onChange={(e) => change({ actions: e.target.value.split("\n") })}
            />
          </label>
          <h2>
            Распределение баллов · {c.rubric.reduce((n, r) => n + r.points, 0)}
            /100
          </h2>
          {c.rubric.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_90px] gap-2">
              <Input
                aria-label={"Критерий " + (i + 1)}
                value={r.label}
                onChange={(e) =>
                  change({
                    rubric: c.rubric.map((a, j) =>
                      j === i ? { ...a, label: e.target.value } : a,
                    ),
                  })
                }
              />
              <Numeric
                name={"Баллы " + (i + 1)}
                value={r.points}
                min={1}
                max={100}
                set={(n) =>
                  change({
                    rubric: c.rubric.map((a, j) =>
                      j === i ? { ...a, points: n ?? 0 } : a,
                    ),
                  })
                }
              />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function Diff({
  p,
  sim,
  module,
  basis,
}: {
  p: Plan;
  sim: Forecast;
  module: Unit;
  basis: Detail["basis"];
}) {
  const old = module.outcomes.find((o) => o.id === p.outcome_id);
  const lines = [
    [
      "Тема",
      p.kind === "new_module" ? null : module.description,
      p.kind === "hours" || p.kind === "criteria"
        ? null
        : p.content.topic + "\n" + p.content.theory,
    ],
    ["Результат обучения", old?.description, sim.fields.description],
    ["Практическое задание", old?.practical_tasks, sim.fields.practical_tasks],
    [
      "Критерии оценивания",
      old?.assessment_criteria,
      sim.fields.assessment_criteria,
    ],
  ];
  return (
    <div className="grid min-w-0 gap-4">
      <h2>
        {kinds[p.kind]} · {p.content.topic}
      </h2>
      <p>{p.content.rationale}</p>
      <div className="diff">
        <div className="before">
          <h4>Было · {module.title}</h4>
          {lines.some(([, value, next]) => next && value) ? (
            lines.map(
              ([label, value, next]) =>
                next && (
                  <div key={label}>
                    <p className="text-xs text-slate-500">{label}</p>
                    <p className="whitespace-pre-line">{value || "—"}</p>
                  </div>
                ),
            )
          ) : (
            <p className="text-slate-500">
              Этих элементов в модуле не было, изменение их добавляет.
            </p>
          )}
        </div>
        <div className="after">
          <h4>
            {p.kind === "new_module" ? "Новый модуль" : "Предлагается"} ·{" "}
            {p.kind === "new_module" ? p.content.topic : module.title}
          </h4>
          {lines.map(
            ([label, prev, value]) =>
              value && (
                <div key={label}>
                  <p className="text-xs text-slate-500">{label}</p>
                  {label === "Тема" && prev && (
                    <p className="whitespace-pre-line">{prev}</p>
                  )}
                  <ins>{value}</ins>
                </div>
              ),
          )}
        </div>
      </div>
      <div className="min-w-0 overflow-auto">
        <table>
          <thead>
            <tr>
              <th>Тема</th>
              <th>Было, ч</th>
              <th>Стало, ч</th>
              <th>Разница</th>
            </tr>
          </thead>
          <tbody>
            {[
              ...p.topics,
              ...keys
                .filter((k) => p.content[`${k}_hours`] > 0)
                .map((k) => ({
                  title: p.content.topic + " · " + categories[k],
                  before: 0,
                  after: p.content[`${k}_hours`],
                })),
            ].map((t, i) => (
              <tr key={i} className="cursor-default">
                <td className="whitespace-normal">
                  {t.after === 0 && t.before > 0 ? (
                    <del>{t.title}</del>
                  ) : (
                    t.title
                  )}
                </td>
                <td>{t.before}</td>
                <td>{t.after}</td>
                <td className="num">
                  <span
                    className={
                      t.after < t.before
                        ? "text-clay"
                        : t.after > t.before
                          ? "text-teal-600"
                          : "text-slate-400"
                    }
                  >
                    {t.after > t.before ? "+" : t.after < t.before ? "−" : ""}
                    {Math.abs(t.after - t.before)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Доказательства</h2>
      {basis.market.map((m, i) => (
        <div className="quote" key={i}>
          <b>
            [{i + 1}] {m.employer}
          </b>{" "}
          · {m.title}{" "}
          {m.source_url && (
            <a
              href={m.source_url}
              target="_blank"
              rel="noreferrer"
              className="text-link"
            >
              Источник ↗
            </a>
          )}
          {m.quotes.map((q, j) => (
            <p key={j}>
              «{q.quote}» · {q.location}
            </p>
          ))}
        </div>
      ))}
      {basis.module_quotes.map((q, i) => (
        <div className="quote program" key={i}>
          {q.location} · «{q.quote}»
        </div>
      ))}
    </div>
  );
}
