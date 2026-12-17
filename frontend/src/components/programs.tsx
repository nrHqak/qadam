import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Layers3,
  PencilLine,
} from "lucide-react";
import {
  pipeline,
  type Fragment,
  type Outcome,
  type Program,
  type Structure,
  type Unit,
} from "@/lib/api";
import { pct, useHistory, useResults, type Match } from "@/lib/analysis";
import { Loading } from "./providers";
import { Button } from "./ui/button";
import { Pipeline, ModulesButton } from "./pipeline";

type Focus = { module?: string; outcome?: string };

export function Programs({
  pid,
  programs,
  writable,
  edit,
}: {
  pid: string;
  programs: Program[];
  writable: boolean;
  edit: (p: Program) => void;
}) {
  const [chosen, choose] = useState("");
  const [focus, setFocus] = useState<Focus>({});
  const program = programs.find((p) => p.id === chosen) ?? programs[0];
  const structure = useQuery({
    queryKey: ["structure", pid, program?.id],
    queryFn: () => pipeline(pid).structure(program!.id),
    enabled: !!program,
  });
  const doc = program?.source_document_id;
  const source = useQuery({
    queryKey: ["document", pid, doc],
    queryFn: () => pipeline(pid).document(doc!),
    enabled: !!doc,
    staleTime: 300000,
  });
  const s = structure.data;
  const unit = s?.modules.find((m, i) => (m.id ?? String(i)) === focus.module);
  const outcome = unit?.outcomes.find(
    (o, i) => (o.id ?? String(i)) === focus.outcome,
  );
  return (
    <>
      <div className="toolbar">
        <p className="grow text-[13px] text-slate-600">
          {programs.length
            ? `${programs.length} ${programs.length === 1 ? "программа" : "программы"} в проекте`
            : ""}
        </p>
        <Pipeline pid={pid} writable={writable} program />
      </div>
      {!program ? (
        <section className="panel empty">
          <BookOpen size={28} />
          <h2>Добавьте образовательную программу</h2>
          <p>
            Загрузите PDF, DOCX или TXT. Qadam выделит модули и результаты
            обучения, а вы сверите их с исходными фрагментами перед сохранением.
          </p>
        </section>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
          <nav
            className="panel lg:sticky lg:top-[68px] lg:max-h-[calc(100dvh-84px)] lg:overflow-auto"
            aria-label="Структура программ"
          >
            <div className="tree">
              {programs.map((p) => {
                const open = p.id === program.id;
                return (
                  <div key={p.id} className="grid gap-px">
                    <button
                      aria-current={open && !focus.module}
                      aria-expanded={open}
                      onClick={() => {
                        choose(p.id);
                        setFocus({});
                      }}
                    >
                      {open ? <ChevronDown /> : <ChevronRight />}
                      <span className="min-w-0 font-medium wrap-anywhere">
                        {p.title}
                        {p.code && (
                          <span className="code ml-1.5">{p.code}</span>
                        )}
                      </span>
                      {p.total_hours != null && (
                        <span className="hrs">{p.total_hours} ч</span>
                      )}
                    </button>
                    {open &&
                      (structure.isLoading ? (
                        <p className="lvl-1 py-2 text-xs text-slate-500">
                          Загрузка структуры…
                        </p>
                      ) : s && !s.modules.length ? (
                        <p className="lvl-1 py-2 text-xs text-slate-500">
                          Модулей пока нет
                        </p>
                      ) : (
                        s?.modules.map((m, i) => {
                          const key = m.id ?? String(i);
                          const here = focus.module === key;
                          return (
                            <div key={key} className="grid gap-px">
                              <button
                                className="lvl-1"
                                aria-current={here && !focus.outcome}
                                onClick={() => setFocus({ module: key })}
                              >
                                <Layers3 />
                                <span className="min-w-0 wrap-anywhere">
                                  {m.code && (
                                    <span className="code mr-1.5">
                                      {m.code}
                                    </span>
                                  )}
                                  {m.title || "Без названия"}
                                </span>
                                {m.total_hours != null && (
                                  <span className="hrs">{m.total_hours}</span>
                                )}
                              </button>
                              {here &&
                                m.outcomes.map((o, j) => {
                                  const ok = o.id ?? String(j);
                                  return (
                                    <button
                                      key={ok}
                                      className="lvl-2"
                                      aria-current={focus.outcome === ok}
                                      onClick={() =>
                                        setFocus({ module: key, outcome: ok })
                                      }
                                    >
                                      <CircleDot />
                                      <span className="line-clamp-2 min-w-0">
                                        {o.code && (
                                          <span className="code mr-1.5">
                                            {o.code}
                                          </span>
                                        )}
                                        {o.description}
                                      </span>
                                    </button>
                                  );
                                })}
                            </div>
                          );
                        })
                      ))}
                  </div>
                );
              })}
            </div>
          </nav>
          <section className="panel min-w-0" aria-live="polite">
            {structure.error ? (
              <p role="alert" className="p-4">
                {structure.error.message}
              </p>
            ) : !s ? (
              <Loading />
            ) : outcome && unit ? (
              <OutcomeView
                pid={pid}
                program={program}
                unit={unit}
                outcome={outcome}
                fragments={source.data?.fragments ?? []}
              />
            ) : unit ? (
              <ModuleView
                pid={pid}
                program={program}
                unit={unit}
                fragments={source.data?.fragments ?? []}
                open={(o) => setFocus({ ...focus, outcome: o })}
              />
            ) : (
              <ProgramView
                pid={pid}
                program={program}
                s={s}
                writable={writable}
                edit={() => edit(program)}
                open={(m) => setFocus({ module: m })}
              />
            )}
          </section>
        </div>
      )}
    </>
  );
}

function sum(list: Unit[], key: keyof Unit) {
  return list.reduce((n, m) => n + (Number(m[key]) || 0), 0);
}
function HourSplit({
  total,
  theory,
  practice,
  assessment,
}: {
  total: number | null | undefined;
  theory: number;
  practice: number;
  assessment: number;
}) {
  const all = Math.max(total ?? 0, theory + practice + assessment) || 1;
  const parts = [
    ["theory", "Теория", theory],
    ["practice", "Практика", practice],
    ["assessment", "Аттестация", assessment],
  ] as const;
  if (!total && !theory && !practice && !assessment)
    return <p className="text-[13px] text-slate-500">Часы не указаны</p>;
  const rest = (total ?? 0) - theory - practice - assessment;
  return (
    <div className="grid gap-2">
      <div className="hourbar" aria-hidden>
        {parts.map(([k, , n]) => (
          <span
            key={k}
            className={k}
            style={{ width: (100 * n) / all + "%" }}
          />
        ))}
      </div>
      <div className="legend">
        {parts.map(([k, label, n]) => (
          <span key={k}>
            <i className={"hourbar-key " + k} />
            {label} <b className="num">{n} ч</b>
          </span>
        ))}
        {total != null && (
          <span>
            Всего <b className="num">{total} ч</b>
            {rest > 0 && (
              <span className="text-slate-500"> · без разбивки {rest}</span>
            )}
            {rest < 0 && (
              <span role="alert"> · разбивка больше объёма на {-rest}</span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

/** Latest completed analysis that compared vacancies with this program. */
function useLinks(pid: string, program: string) {
  const history = useHistory(pid);
  const run = history.data?.find(
    (r) => r.status === "completed" && r.parameters.program_id === program,
  );
  const results = useResults(pid, run?.id ?? "");
  return run && results.data
    ? { run, rows: results.data.rows, matches: results.data.matches }
    : run
      ? { run, rows: [], matches: [] as Match[], loading: true }
      : null;
}
function Linked({
  pid,
  program,
  filter,
}: {
  pid: string;
  program: string;
  filter: (m: Match) => boolean;
}) {
  const links = useLinks(pid, program);
  if (!links)
    return (
      <p className="text-[13px] text-slate-500">
        Связи появятся после анализа компетенций с этой программой.{" "}
        <Link className="text-link" href="/analysis">
          Настроить анализ
        </Link>
      </p>
    );
  if ("loading" in links) return <p className="text-xs">Загрузка связей…</p>;
  const best = new Map<string, number | null>();
  for (const m of links.matches.filter(
    (m) => m.review_status !== "rejected" && filter(m),
  )) {
    const prev = best.get(m.result_id);
    best.set(
      m.result_id,
      prev == null ? m.coverage_level : Math.max(prev, m.coverage_level ?? 0),
    );
  }
  const items = links.rows.filter((r) => best.has(r.id));
  if (!items.length)
    return (
      <p className="text-[13px] text-slate-500">
        В последнем анализе совпадений с этим элементом не найдено.
      </p>
    );
  return (
    <ul className="grid gap-1.5">
      {items.map((r) => {
        const level = best.get(r.id) ?? null;
        return (
          <li key={r.id} className="flex items-center gap-2 text-[13px]">
            <span
              className={
                "swatch-sm " +
                (level == null ? "lv-none" : "lv-" + Math.round(level * 100))
              }
            >
              {pct(level)}
            </span>
            <Link
              className="hover:underline"
              href={"/analysis?skill=" + encodeURIComponent(r.name)}
            >
              {r.name}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Evidence({
  id,
  fragments,
}: {
  id?: string | null;
  fragments: Fragment[];
}) {
  const f = fragments.find((x) => x.id === id);
  if (!id)
    return (
      <p className="text-[13px] text-slate-500">Без привязки к документу</p>
    );
  if (!f)
    return <p className="text-[13px] text-slate-500">Фрагмент загружается…</p>;
  return (
    <blockquote className="quote program">
      {f.text}
      <small>
        {f.page ? "Стр. " + f.page + " · " : ""}
        {f.cells
          ? "Таблица"
          : f.kind === "heading"
            ? "Заголовок"
            : "Абзац"}{" "}
        {f.position}
      </small>
    </blockquote>
  );
}

function ProgramView({
  pid,
  program,
  s,
  writable,
  edit,
  open,
}: {
  pid: string;
  program: Program;
  s: Structure;
  writable: boolean;
  edit: () => void;
  open: (m: string) => void;
}) {
  const outcomes = s.modules.reduce((n, m) => n + m.outcomes.length, 0);
  const practical = s.modules.reduce(
    (n, m) => n + m.outcomes.filter((o) => o.practical_tasks).length,
    0,
  );
  return (
    <>
      <div className="detail-head">
        <div className="min-w-0">
          <h2 className="text-lg wrap-anywhere">{s.title}</h2>
          <p className="mt-0.5 text-[13px] text-slate-600">
            {[s.code && "Код " + s.code, s.qualification]
              .filter(Boolean)
              .join(" · ") || "Код и квалификация не указаны"}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={edit}>
            <PencilLine />
            {writable ? "Изменить сведения" : "Сведения"}
          </Button>
          <ModulesButton program={program} pid={pid} writable={writable} />
        </div>
      </div>
      <div className="detail-body">
        <div className="metrics">
          <div>
            Модули<strong>{s.modules.length}</strong>
          </div>
          <div>
            Результаты обучения<strong>{outcomes}</strong>
          </div>
          <div>
            С практическим заданием<strong>{practical}</strong>
          </div>
        </div>
        <div>
          <div className="field-label">Часы по модулям</div>
          <HourSplit
            total={s.total_hours}
            theory={sum(s.modules, "theory_hours")}
            practice={sum(s.modules, "practice_hours")}
            assessment={sum(s.modules, "assessment_hours")}
          />
        </div>
        {program.description && (
          <p className="text-[13px] whitespace-pre-line text-slate-700">
            {program.description}
          </p>
        )}
        <div>
          <div className="field-label">Модули</div>
          {s.modules.length ? (
            <div className="table-wrap rounded-md border">
              <table>
                <thead>
                  <tr>
                    <th>Модуль</th>
                    <th className="text-right">Часы</th>
                    <th className="text-right hide-sm">Практика</th>
                    <th className="text-right">РО</th>
                  </tr>
                </thead>
                <tbody>
                  {s.modules.map((m, i) => (
                    <tr
                      key={m.id ?? i}
                      className="row"
                      onClick={() => open(m.id ?? String(i))}
                    >
                      <td>
                        <button className="job">
                          {m.code && (
                            <span className="mono mr-1.5 text-xs text-slate-500">
                              {m.code}
                            </span>
                          )}
                          {m.title || "Без названия"}
                        </button>
                      </td>
                      <td className="num text-right">{m.total_hours ?? "—"}</td>
                      <td className="num text-right hide-sm">
                        {m.practice_hours ?? "—"}
                      </td>
                      <td className="num text-right">{m.outcomes.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="note warn">
              Структура пуста. Откройте «Структура», чтобы добавить модули и
              результаты обучения.
            </p>
          )}
        </div>
        <div>
          <div className="field-label">Компетенции, найденные в программе</div>
          <Linked pid={pid} program={program.id} filter={() => true} />
        </div>
      </div>
    </>
  );
}

function ModuleView({
  pid,
  program,
  unit,
  fragments,
  open,
}: {
  pid: string;
  program: Program;
  unit: Unit;
  fragments: Fragment[];
  open: (o: string) => void;
}) {
  return (
    <>
      <div className="detail-head">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">{program.title}</p>
          <h2 className="text-lg wrap-anywhere">
            {unit.code && (
              <span className="mono mr-2 text-sm text-slate-500">
                {unit.code}
              </span>
            )}
            {unit.title}
          </h2>
        </div>
        <Button size="sm" variant="ghost" asChild>
          <Link href="/curriculum">
            <Layers3 />
            Изменения модуля
          </Link>
        </Button>
      </div>
      <div className="detail-body">
        <div>
          <div className="field-label">Часы</div>
          <HourSplit
            total={unit.total_hours}
            theory={unit.theory_hours ?? 0}
            practice={unit.practice_hours ?? 0}
            assessment={unit.assessment_hours ?? 0}
          />
        </div>
        {unit.description && (
          <div>
            <div className="field-label">Описание и темы</div>
            <p className="text-[13px] whitespace-pre-line text-slate-700">
              {unit.description}
            </p>
          </div>
        )}
        <div>
          <div className="field-label">Источник в документе</div>
          <Evidence id={unit.evidence_fragment_id} fragments={fragments} />
        </div>
        <div>
          <div className="field-label">
            Результаты обучения · {unit.outcomes.length}
          </div>
          {unit.outcomes.length ? (
            <ol className="grid gap-px overflow-hidden rounded-md border">
              {unit.outcomes.map((o, i) => (
                <li key={o.id ?? i}>
                  <button
                    className="line border-0 hover:bg-slate-50"
                    onClick={() => open(o.id ?? String(i))}
                  >
                    <span className="grid min-w-0 gap-0.5 text-[13px]">
                      <span>
                        {o.code && (
                          <span className="mono mr-1.5 text-xs text-slate-500">
                            {o.code}
                          </span>
                        )}
                        {o.description}
                      </span>
                      <span className="text-xs text-slate-500">
                        {[
                          o.practical_tasks ? "Есть практика" : "Без практики",
                          o.assessment_criteria
                            ? "есть критерии"
                            : "без критериев",
                        ].join(", ")}
                      </span>
                    </span>
                    <ChevronRight />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-slate-500">
              Результаты не указаны. Без них анализ не сможет оценить покрытие.
            </p>
          )}
        </div>
        <div>
          <div className="field-label">Связанные компетенции</div>
          <Linked
            pid={pid}
            program={program.id}
            filter={(m) => !!unit.id && m.module_id === unit.id}
          />
        </div>
      </div>
    </>
  );
}

function OutcomeView({
  pid,
  program,
  unit,
  outcome: o,
  fragments,
}: {
  pid: string;
  program: Program;
  unit: Unit;
  outcome: Outcome;
  fragments: Fragment[];
}) {
  return (
    <>
      <div className="detail-head">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">
            {program.title} › {unit.title}
          </p>
          <h2 className="text-lg wrap-anywhere">
            {o.code && (
              <span className="mono mr-2 text-sm text-slate-500">{o.code}</span>
            )}
            {o.description}
          </h2>
        </div>
      </div>
      <div className="detail-body">
        {(
          [
            ["Практические задания", o.practical_tasks],
            ["Критерии оценивания", o.assessment_criteria],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <div className="field-label">{k}</div>
            {v ? (
              <p className="text-[13px] whitespace-pre-line">{v}</p>
            ) : (
              <p className="text-[13px] text-slate-500">Не указано</p>
            )}
          </div>
        ))}
        <div>
          <div className="field-label">Источник в документе</div>
          <Evidence id={o.evidence_fragment_id} fragments={fragments} />
        </div>
        <div>
          <div className="field-label">Связанные компетенции</div>
          <Linked
            pid={pid}
            program={program.id}
            filter={(m) => !!o.id && m.curriculum_evidence?.outcome_id === o.id}
          />
        </div>
        <div className="flex flex-wrap gap-2 border-t pt-3">
          <Button size="sm" variant="ghost" asChild>
            <Link href="/analysis">
              <ChartNoAxesCombined />
              Анализ компетенций
            </Link>
          </Button>
        </div>
      </div>
    </>
  );
}
