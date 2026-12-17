"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpDown,
  ChevronRight,
  History,
  Play,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { type Vacancy, type Program, request } from "@/lib/api";
import { experience } from "@/lib/ru";
import {
  useHistory,
  historyPath,
  active,
  useResults,
  metric,
  pct,
  score,
  scope,
  stamp,
  type Run,
  type Skill,
  type Match,
} from "@/lib/analysis";
import { Loading } from "./providers";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Modal } from "./shell";
import { AnalysisCharts } from "./analysis-charts";
import { EvidencePanel } from "./evidence";

type Props = {
  pid: string;
  writable: boolean;
  jobs: Vacancy[];
  programs: Program[];
};

function Setup({
  jobs,
  programs,
  pid,
  done,
  previous,
}: { previous?: Run; done: (id: string) => void } & Omit<Props, "writable">) {
  const initial = previous?.parameters;
  const [demo, setDemo] = useState(
    initial?.demo ?? (jobs.length > 0 && jobs.every((j) => j.is_demo)),
  );
  const [program, setProgram] = useState(
    programs.find((p) => p.id === initial?.program_id)?.id ??
      (initial ? "" : (programs[0]?.id ?? "")),
  );
  const list = jobs.filter((j) => j.is_demo === demo);
  function choices(key: "region" | "qualification" | "source") {
    return Array.from(
      new Set(list.map((j) => j[key]).filter((x): x is string => !!x)),
    ).sort();
  }
  const launch = useMutation({
    mutationFn: (body: object) => request<Run>(historyPath(pid), "POST", body),
    onSuccess: (r) => done(r.id),
  });
  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        launch.mutate({
          ...Object.fromEntries(data),
          program_id: program || null,
          complete: !!program && data.has("complete"),
          demo,
          sources: data.getAll("sources"),
          published_from: data.get("published_from") || null,
          published_to: data.get("published_to") || null,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Программа
          <select value={program} onChange={(e) => setProgram(e.target.value)}>
            <option value="">Только рынок труда</option>
            {programs.map((p) => (
              <option value={p.id} key={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Набор данных
          <select
            value={demo ? "demo" : "real"}
            onChange={(e) => setDemo(e.target.value === "demo")}
          >
            <option value="real">
              Реальные вакансии · {jobs.filter((j) => !j.is_demo).length}
            </option>
            <option value="demo">
              Демонстрационные · {jobs.filter((j) => j.is_demo).length}
            </option>
          </select>
        </label>
        <label key={"region" + demo}>
          Регион
          <select name="region" defaultValue={initial?.region}>
            <option value="">Все регионы</option>
            {choices("region").map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          Профессия
          <Input
            name="profession"
            placeholder="Часть названия должности"
            defaultValue={initial?.profession}
          />
        </label>
        <label>
          Публикация с
          <Input
            type="date"
            name="published_from"
            defaultValue={initial?.published_from ?? ""}
          />
        </label>
        <label>
          Публикация по
          <Input
            type="date"
            name="published_to"
            defaultValue={initial?.published_to ?? ""}
          />
        </label>
        <label key={"q" + demo}>
          Квалификация
          <select name="qualification" defaultValue={initial?.qualification}>
            <option value="">Все квалификации</option>
            {choices("qualification").map((q) => (
              <option key={q}>{q}</option>
            ))}
          </select>
        </label>
        <label>
          Опыт
          <select name="experience" defaultValue={initial?.experience}>
            <option value="">Любой опыт</option>
            {Object.entries(experience).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="flex flex-wrap gap-4" key={String(demo)}>
        <legend className="mb-2 text-sm font-medium">
          Источники · без выбора учитываются все
        </legend>
        {choices("source").map((s) => (
          <label className="flex items-center" key={s}>
            <input
              type="checkbox"
              name="sources"
              value={s}
              defaultChecked={initial?.sources.includes(s)}
            />
            {s}
          </label>
        ))}
      </fieldset>
      <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
        {program ? (
          <>
            <label
              className="mb-2 flex items-center text-slate-900"
              key={program}
            >
              <input
                type="checkbox"
                name="complete"
                defaultChecked={
                  program === initial?.program_id && initial.complete
                }
              />
              Проверил комплект материалов программы, все разделы загружены
            </label>
            Только при полном комплекте отсутствие совпадения может дать 0%.
            Иначе покрытие останется неизвестным.
          </>
        ) : (
          "Без программы доступны спрос и цитаты из вакансий. Для сравнения добавьте материалы в разделе «Образовательные программы»."
        )}
      </div>
      {launch.error && <p role="alert">{launch.error.message}</p>}
      <div className="flex justify-end">
        <Button disabled={!list.length || launch.isPending}>
          <Play />
          Запустить анализ
        </Button>
      </div>
    </form>
  );
}

export default function Analysis(props: Props) {
  const { pid, writable } = props;
  const history = useHistory(pid);
  const query = useQueryClient();
  const [selected, select] = useState("");
  const [setup, show] = useState(false);
  if (history.error) return <p role="alert">{history.error.message}</p>;
  if (!history.data) return <Loading />;
  const runs = history.data;
  const run = runs.find((r) => r.id === selected) ?? runs[0];

  return (
    <>
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-4">
        {run ? (
          <div className="flex min-w-0 items-center gap-3">
            <History size={18} className="text-slate-500" />
            <select
              aria-label="История анализов"
              className="min-w-0 max-w-full truncate text-sm lg:max-w-[540px]"
              value={run.id}
              onChange={(e) => select(e.target.value)}
            >
              {runs.map((r, i) => (
                <option key={r.id} value={r.id}>
                  №{runs.length - i} · {stamp(r)} · {scope(r)}{" "}
                  {r.is_stale ? "· Устарел" : ""}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <h2>Первый анализ</h2>
        )}
        {writable && (
          <Button disabled={!props.jobs.length} onClick={() => show(true)}>
            <SlidersHorizontal />
            Настроить анализ
          </Button>
        )}
      </section>
      {setup && (
        <Modal wide title="Параметры анализа" close={() => show(false)}>
          <Setup
            {...props}
            previous={run}
            done={(id) => {
              select(id);
              show(false);
              void query.invalidateQueries({ queryKey: ["analyses", pid] });
            }}
          />
        </Modal>
      )}
      {!run ? (
        <section className="panel empty">
          <h2>
            {props.jobs.length
              ? "Спрос на навыки и покрытие программы"
              : "Добавьте вакансии"}
          </h2>
          <p>
            {props.jobs.length
              ? "Выберите программу и фильтры вакансий. Результаты каждого запуска сохранятся в истории."
              : "Импортируйте данные в разделе «Рынок труда», чтобы начать анализ."}
          </p>
        </section>
      ) : active(run) ? (
        <section className="panel p-6" role="status">
          <h2>
            {run.stage} · {run.progress}%
          </h2>
          <progress
            className="mt-3 w-full accent-teal-600"
            max={100}
            value={run.progress}
          />
        </section>
      ) : run.error ? (
        <div className="panel p-5" role="alert">
          {run.error}
        </div>
      ) : (
        <Results key={run.id} run={run} pid={pid} writable={writable} />
      )}
    </>
  );
}

function state(s: Skill) {
  if (s.coverage == null) return "Нет данных";
  if (s.coverage === 1) return "Покрыто";
  return (s.gap ?? 0) >= 0.5 ? "Критичный" : "Дефицит";
}
const headings = {
  name: "Компетенция",
  demand: "Спрос",
  coverage: "Покрытие",
  gap: "Приоритет",
};
type Column = keyof typeof headings;
const category: Record<string, string> = {
  experience: "Опыт",
  certificate: "Сертификат",
  qualification: "Квалификация",
  hard: "Профессиональный навык",
  soft: "Гибкий навык",
  tool: "Инструмент",
};

function Results({
  run,
  pid,
  writable,
}: {
  run: Run;
  pid: string;
  writable: boolean;
}) {
  const info = useResults(pid, run.id);
  const duplicate = useMutation({
    mutationFn: ({ index, status }: { index: number; status: string }) =>
      request(
        "/analyses/" + run.id + "/duplicates/" + index + "/review",
        "POST",
        { status },
      ),
    onSuccess: async () => {
      await info.refetch();
    },
  });
  const [current, choose] = useState("");
  const [term, search] = useState("");
  const [status, filter] = useState("");
  const [sort, order] = useState<{ key: Column; desc: boolean }>({
    key: "gap",
    desc: true,
  });
  if (info.error) return <p role="alert">{info.error.message}</p>;
  if (!info.data) return <Loading />;
  const { detail, rows, matches } = info.data;
  const { diagnostics: d, metrics: m, parameters: p } = detail;
  const subset = rows
    .filter(
      (s) =>
        s.name.toLowerCase().includes(term.trim().toLowerCase()) &&
        (!status || state(s) === status),
    )
    .sort((a, b) => {
      const x = a[sort.key],
        y = b[sort.key];
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (
        (sort.desc ? -1 : 1) *
        (typeof x === "string"
          ? x.localeCompare(String(y), "ru")
          : x - Number(y))
      );
    });
  const selected = rows.find((s) => s.id === current);
  const bySkill = new Map<string, Match[]>();
  for (const match of matches) {
    const list = bySkill.get(match.result_id) ?? [];
    list.push(match);
    bySkill.set(match.result_id, list);
  }
  const params = [
    p.region,
    p.profession,
    p.qualification,
    experience[p.experience as keyof typeof experience],
    p.sources.join(", "),
    p.published_from && "с " + p.published_from,
    p.published_to && "по " + p.published_to,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      {(run.is_stale || m.small_sample) && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <TriangleAlert size={17} />
          <span>
            {run.is_stale && "Данные изменились. Запустите анализ заново. "}
            {m.small_sample &&
              "Малая выборка (" +
                m.vacancies +
                "). Выводы ограничены этими вакансиями."}
          </span>
        </div>
      )}
      <section className="panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="wrap-anywhere">{scope(run)}</h2>
          <span className="text-xs text-slate-500">
            {stamp(run)} ·{" "}
            {run.provider === "local" ? "Локальные правила" : run.model}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
          {[
            ["Индекс соответствия", metric(m.alignment)],
            ["Вакансии", m.vacancies],
            ["Компетенции", m.skills],
            ["Дефициты", m.known ? m.gaps : "—"],
            ["Покрытие неизвестно", pct(m.unknown_share)],
          ].map(([label, value], i) => (
            <div key={label} className="text-[13px] text-slate-500">
              {label}
              <strong
                className={
                  "block text-2xl font-semibold tabular-nums " +
                  (i ? "text-slate-800" : "text-primary")
                }
              >
                {value}
              </strong>
            </div>
          ))}
        </div>
        <p className="mt-4 border-t pt-3 text-xs leading-5 text-slate-500">
          Покрытие известно для {m.known} из {m.skills} компетенций.{" "}
          {run.program_title
            ? "Индекс отражает содержание документов. Он не оценивает навыки студентов."
            : "Программа не выбрана. Индекс и дефициты не рассчитаны."}
        </p>
        <details className="mt-2 text-xs text-slate-600">
          <summary className="cursor-pointer font-medium text-primary">
            Выборка и методика
          </summary>
          <div className="mt-2 grid gap-1 leading-5">
            <p>
              {params || "Все вакансии набора"} ·{" "}
              {d.complete ? "Комплект подтверждён" : "Полнота не подтверждена"}
            </p>
            <p>
              {run.model} · {run.embedding_model ?? "Лексический поиск"} ·{" "}
              {run.prompt_version} · {run.methodology}
            </p>
            <p>
              Запросы {d.usage.requests} · Из кеша {d.usage.cache_hits} · Токены{" "}
              {d.usage.tokens}
            </p>
            <p>
              Спрос — доля уникальных вакансий с обязательным навыком. Приоритет
              — спрос × (1 − покрытие) × 100. От 50 баллов дефицит считается
              критичным. Индекс — среднее известного покрытия с весами по
              спросу.
            </p>
          </div>
        </details>
      </section>
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <h2>Матрица компетенций</h2>
          <div className="flex min-w-0 flex-wrap gap-2">
            <Input
              className="sm:w-52"
              type="search"
              placeholder="Поиск компетенции"
              aria-label="Поиск компетенции"
              value={term}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Статус покрытия"
              className="text-xs"
              value={status}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">Все статусы</option>
              {["Критичный", "Дефицит", "Покрыто", "Нет данных"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                {(Object.keys(headings) as Column[]).map((k) => (
                  <th
                    key={k}
                    aria-sort={
                      sort.key === k
                        ? sort.desc
                          ? "descending"
                          : "ascending"
                        : "none"
                    }
                  >
                    <button
                      className="flex items-center gap-1"
                      onClick={() =>
                        order({
                          key: k,
                          desc: sort.key === k ? !sort.desc : k !== "name",
                        })
                      }
                    >
                      {headings[k]}
                      <ArrowUpDown
                        size={13}
                        className={sort.key === k ? "text-primary" : ""}
                      />
                    </button>
                  </th>
                ))}
                <th>Статус</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {subset.map((s) => (
                <tr
                  key={s.id}
                  className="hover:bg-teal-50/50"
                  onClick={() => choose(s.id)}
                >
                  <td>
                    <button className="max-w-72 text-left font-medium whitespace-normal text-slate-900 hover:text-primary">
                      {s.name}
                    </button>
                    {s.category === "soft" && " · Гибкий навык"}
                  </td>
                  <td>
                    {s.count}/{m.vacancies} · {pct(s.demand)}
                  </td>
                  <td>{pct(s.coverage)}</td>
                  <td className="font-semibold">{score(s.gap)}</td>
                  <td>
                    <span
                      className={
                        "rounded-full px-2.5 py-1 text-xs " +
                        (s.coverage == null
                          ? "bg-slate-100"
                          : s.coverage === 1
                            ? "bg-teal-50 text-teal-700"
                            : (s.gap ?? 0) >= 0.5
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-800")
                      }
                    >
                      {state(s)}
                    </span>
                  </td>
                  <td>
                    <ChevronRight size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!subset.length && (
          <p className="p-5 text-slate-500">
            {rows.length
              ? "Совпадений нет"
              : "В исходных текстах нет подтверждённых обязательных навыков."}
          </p>
        )}
      </section>
      {selected && (
        <EvidencePanel
          key={selected.id}
          skill={selected}
          run={{ ...detail, parameters: { ...p, complete: d.complete } }}
          pid={pid}
          writable={writable && !run.is_stale}
          matches={bySkill.get(selected.id) ?? []}
          close={() => choose("")}
        />
      )}
      {!!rows.length && (
        <AnalysisCharts
          rows={rows}
          modules={d.modules}
          matches={bySkill}
          choose={choose}
        />
      )}
      <section className="panel grid gap-3 p-5 text-sm">
        <h2>Проверка извлечения</h2>
        {[
          { list: d.unverified, label: "Нужна сверка с оригиналом" },
          { list: d.other, label: "Вне расчёта спроса" },
        ].map(({ list, label }) => (
          <details key={label}>
            <summary className="cursor-pointer">
              {label} · {list.length}
            </summary>
            {list.map((n, i) => (
              <div key={i} className="mt-3 border-t pt-3">
                <b>{n.name}</b> ·{" "}
                {n.reason ??
                  (n.requirement_type === "preferred"
                    ? "Желательно"
                    : category[n.category ?? ""])}
                <p className="text-slate-500">
                  {n.title ?? n.module_name}{" "}
                  {n.source_url && (
                    <a
                      className="text-primary"
                      href={n.source_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Источник ↗
                    </a>
                  )}
                </p>
                {n.quote && <q>{n.quote}</q>}
              </div>
            ))}
          </details>
        ))}
        <details>
          <summary className="cursor-pointer">
            Похожие названия · {d.duplicates.length}
          </summary>
          <p className="my-2 text-slate-500">
            Если термины обозначают одно действие над одним объектом, можно
            принять первое название для обоих. Изменение действует со следующего
            запуска в этом проекте.
          </p>
          {duplicate.error && <p role="alert">{duplicate.error.message}</p>}
          {Object.entries(d.aliases ?? {}).map(([from, to]) => (
            <div key={from}>
              {from} → {to}
            </div>
          ))}
          {d.duplicates.map((v, i) => (
            <div key={i} className="my-3 grid gap-2 border-t pt-3">
              <b>
                {v.first} · {v.second} · {pct(v.similarity)}
              </b>
              <q>{v.first_quote}</q>
              <q>{v.second_quote}</q>
              {v.status === "pending_review" ? (
                writable &&
                !run.is_stale && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={duplicate.isPending}
                      onClick={() =>
                        duplicate.mutate({ index: i, status: "confirmed" })
                      }
                    >
                      Объединить при следующем анализе
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={duplicate.isPending}
                      onClick={() =>
                        duplicate.mutate({ index: i, status: "rejected" })
                      }
                    >
                      Оставить раздельно
                    </Button>
                  </div>
                )
              ) : (
                <span>
                  {v.status === "confirmed"
                    ? "Объединение подтверждено"
                    : "Оставлены раздельно"}
                </span>
              )}
            </div>
          ))}
        </details>
      </section>
    </>
  );
}
