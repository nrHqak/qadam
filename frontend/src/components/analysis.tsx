"use client";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  History,
  Play,
  Search,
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
import { param, useMedia } from "@/lib/hooks";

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
            placeholder="Например, техник КИПиА…"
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
      <div className="note grid">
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
      {run && (
        <div className="toolbar">
          <label className="flex min-w-0 grow items-center gap-2">
            <History size={16} className="shrink-0 text-slate-500" />
            <span className="sr-only">История анализов</span>
            <select
              aria-label="История анализов"
              className="h-8 min-w-0 max-w-full truncate py-0 text-[13px] lg:max-w-[560px]"
              value={run.id}
              onChange={(e) => select(e.target.value)}
            >
              {runs.map((r, i) => (
                <option key={r.id} value={r.id}>
                  №{runs.length - i} · {stamp(r)} · {scope(r)}
                  {r.is_stale ? " · устарел" : ""}
                </option>
              ))}
            </select>
          </label>
          {writable && (
            <Button
              size="sm"
              disabled={!props.jobs.length}
              onClick={() => show(true)}
            >
              <SlidersHorizontal />
              Настроить анализ
            </Button>
          )}
        </div>
      )}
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
              ? "Сравните спрос рынка с программой"
              : "Сначала добавьте вакансии"}
          </h2>
          <p>
            {props.jobs.length
              ? "Выберите программу и фильтры вакансий. Каждый запуск сохраняется в истории, его можно открыть повторно."
              : "Импортируйте карточки в разделе «Рынок труда», затем вернитесь к анализу."}
          </p>
          {writable && props.jobs.length > 0 && (
            <Button onClick={() => show(true)}>
              <SlidersHorizontal />
              Настроить анализ
            </Button>
          )}
        </section>
      ) : active(run) ? (
        <section className="panel grid gap-3 p-5" role="status">
          <h2>
            {run.stage} · {run.progress}%
          </h2>
          <progress
            className="progress w-full"
            max={100}
            value={run.progress}
          />
          <p className="text-xs text-slate-500">
            Обработка идёт на сервере. Страницу можно не обновлять.
          </p>
        </section>
      ) : run.error ? (
        <div className="note bad" role="alert">
          <TriangleAlert />
          <span>{run.error} Проверьте данные и запустите анализ повторно.</span>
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
const tone: Record<string, string> = {
  "Нет данных": "",
  Покрыто: "ok",
  Критичный: "bad",
  Дефицит: "warn",
};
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
  const narrow = useMedia("(max-width: 960px)");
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
  const [wanted] = useState(() => param("skill"));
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
  const selected =
    rows.find((s) => s.id === current) ??
    (current === "" && wanted
      ? rows.find((s) => s.name.toLowerCase() === wanted.toLowerCase())
      : undefined);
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
  const panel = selected && (
    <EvidencePanel
      key={selected.id}
      skill={selected}
      run={{ ...detail, parameters: { ...p, complete: d.complete } }}
      pid={pid}
      writable={writable && !run.is_stale}
      matches={bySkill.get(selected.id) ?? []}
      close={narrow ? undefined : () => choose("-")}
    />
  );
  return (
    <>
      {(run.is_stale || m.small_sample) && (
        <div className="note warn">
          <TriangleAlert />
          <span>
            {run.is_stale &&
              "Данные изменились после этого запуска. Запустите анализ заново. "}
            {m.small_sample &&
              "Малая выборка (" +
                m.vacancies +
                "). Выводы ограничены этими вакансиями."}
          </span>
        </div>
      )}
      <div className="metrics">
        {[
          ["Индекс соответствия", metric(m.alignment), "lead"],
          ["Вакансии", m.vacancies],
          ["Компетенции", m.skills],
          ["Дефициты", m.known ? m.gaps : "—"],
          ["Покрытие неизвестно", pct(m.unknown_share)],
        ].map(([label, value, cls]) => (
          <div key={label} className={cls ? String(cls) : undefined}>
            {label}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <details className="methodology">
        <summary>
          {run.program_title
            ? `Покрытие известно для ${m.known} из ${m.skills} компетенций. Индекс отражает содержание документов, а не умения студентов.`
            : "Программа не выбрана, поэтому индекс и дефициты не рассчитаны."}{" "}
          <span className="text-link">Выборка и методика</span>
        </summary>
        <div className="mt-2 grid gap-1 leading-5">
          <p>
            {params || "Все вакансии набора"} ·{" "}
            {d.complete ? "Комплект подтверждён" : "Полнота не подтверждена"} ·{" "}
            {run.provider === "local" ? "Локальные правила" : run.model}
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
            Спрос — доля уникальных вакансий с обязательным навыком. Приоритет —
            спрос × (1 − покрытие) × 100. От 50 баллов дефицит считается
            критичным. Индекс — среднее известного покрытия с весами по спросу.
          </p>
        </div>
      </details>
      <div className={panel && !narrow ? "split" : "grid"}>
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>
              Матрица компетенций <span className="count">{rows.length}</span>
            </h2>
            <div className="flex min-w-0 flex-wrap gap-2">
              <span className="relative">
                <Search
                  size={15}
                  className="pointer-events-none absolute top-2 left-2.5 text-slate-400"
                />
                <Input
                  className="h-8 pl-8 sm:w-52"
                  type="search"
                  placeholder="Поиск компетенции…"
                  aria-label="Поиск компетенции"
                  value={term}
                  onChange={(e) => search(e.target.value)}
                />
              </span>
              <select
                aria-label="Статус покрытия"
                className="h-8 py-0 text-[13px]"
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
          <div className="table-wrap max-h-[calc(100dvh-220px)]">
            <table>
              <thead>
                <tr>
                  {(Object.keys(headings) as Column[]).map((k) => (
                    <th
                      key={k}
                      className={k === "name" ? "" : "w-[18%]"}
                      aria-sort={
                        sort.key === k
                          ? sort.desc
                            ? "descending"
                            : "ascending"
                          : "none"
                      }
                    >
                      <button
                        className="flex items-center gap-1 hover:text-slate-900"
                        onClick={() =>
                          order({
                            key: k,
                            desc: sort.key === k ? !sort.desc : k !== "name",
                          })
                        }
                      >
                        {headings[k]}
                        {sort.key === k ? (
                          sort.desc ? (
                            <ArrowDown size={13} className="text-slate-900" />
                          ) : (
                            <ArrowUp size={13} className="text-slate-900" />
                          )
                        ) : (
                          <ArrowUpDown size={13} />
                        )}
                      </button>
                    </th>
                  ))}
                  <th className="hide-sm">Статус</th>
                </tr>
              </thead>
              <tbody>
                {subset.map((s) => (
                  <tr
                    key={s.id}
                    className="row"
                    aria-selected={s.id === selected?.id}
                    onClick={() => choose(s.id)}
                  >
                    <td>
                      <button
                        className="job"
                        onClick={(e) => {
                          e.stopPropagation();
                          choose(s.id);
                        }}
                      >
                        {s.name}
                      </button>
                      {s.category === "soft" && (
                        <span className="text-xs text-slate-500">
                          Гибкий навык
                        </span>
                      )}
                    </td>
                    <td>
                      <span
                        className="meter"
                        title={`${s.count} из ${m.vacancies} вакансий`}
                      >
                        <i>
                          <b style={{ width: s.demand * 100 + "%" }} />
                        </i>
                        {pct(s.demand)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={
                          "meter cover" + (s.coverage == null ? " unknown" : "")
                        }
                      >
                        <i>
                          <b style={{ width: (s.coverage ?? 0) * 100 + "%" }} />
                        </i>
                        {pct(s.coverage)}
                      </span>
                    </td>
                    <td>
                      {s.gap == null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span
                          className={
                            "gap-score " +
                            ((s.gap ?? 0) >= 0.5
                              ? "critical"
                              : s.gap === 0
                                ? "none"
                                : "")
                          }
                        >
                          {score(s.gap)}
                        </span>
                      )}
                    </td>
                    <td className="hide-sm">
                      <span className={"tag " + tone[state(s)]}>
                        {state(s)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!subset.length && (
              <p className="p-5 text-[13px] text-slate-500">
                {rows.length
                  ? "Под фильтр ничего не подходит."
                  : "В исходных текстах нет подтверждённых обязательных навыков."}
              </p>
            )}
          </div>
        </section>
        {panel && !narrow && (
          <aside className="panel detail" aria-label="Доказательства">
            {panel}
          </aside>
        )}
      </div>
      {panel && narrow && (
        <Modal sheet title="Доказательства" close={() => choose("-")}>
          {panel}
        </Modal>
      )}
      {!!rows.length && (
        <AnalysisCharts
          rows={rows}
          modules={d.modules}
          matches={bySkill}
          choose={choose}
        />
      )}
      <details className="panel group">
        <summary className="panel-head cursor-pointer border-b-0 group-open:border-b">
          <h2>Проверка извлечения</h2>
          <span className="text-xs text-slate-500">
            Сверка {d.unverified.length} · Вне расчёта {d.other.length} ·
            Похожие названия {d.duplicates.length}
          </span>
        </summary>
        <div className="grid gap-3 p-4 text-[13px]">
          {[
            { list: d.unverified, label: "Нужна сверка с оригиналом" },
            { list: d.other, label: "Вне расчёта спроса" },
          ].map(({ list, label }) => (
            <details key={label}>
              <summary className="cursor-pointer font-medium">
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
                        className="text-link"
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
            <summary className="cursor-pointer font-medium">
              Похожие названия · {d.duplicates.length}
            </summary>
            <p className="my-2 text-slate-500">
              Если термины обозначают одно действие над одним объектом, можно
              принять первое название для обоих. Изменение действует со
              следующего запуска в этом проекте.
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
        </div>
      </details>
    </>
  );
}
