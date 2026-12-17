import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  FileWarning,
  GitPullRequest,
  RefreshCw,
} from "lucide-react";
import { request, type Catalog, type Program, type Vacancy } from "@/lib/api";
import {
  metric,
  pct,
  scope,
  score,
  stamp,
  useHistory,
  useResults,
  active,
  type Run,
} from "@/lib/analysis";
import { path, type Workspace } from "@/lib/curriculum";
import type { Assignment } from "@/lib/interview";

type Props = {
  pid: string;
  jobs: Vacancy[];
  catalog: Catalog;
  programs: Program[];
  writable: boolean;
};

type Stage = {
  key: string;
  title: string;
  href: string;
  value: string;
  state: "done" | "now" | "todo";
  hint: string;
};

export function Overview({ pid, jobs, catalog, programs, writable }: Props) {
  const history = useHistory(pid);
  const runs = history.data ?? [];
  const current = runs.find((r) => r.status === "completed");
  const results = useResults(pid, current?.id ?? "");
  const curriculum = useQuery({
    queryKey: ["curriculum", pid],
    queryFn: () => request<Workspace>(path(pid)),
  });
  const interviews = useQuery({
    queryKey: ["interviews", pid],
    queryFn: () =>
      request<Assignment[]>("/projects/" + pid + "/interview-assignments"),
  });
  const real = jobs.filter((j) => !j.is_demo);
  const texts = real.some((j) => j.raw_text) || jobs.some((j) => j.raw_text);
  const changes = curriculum.data?.changes ?? [];
  const review = changes.filter((c) => c.status === "pending_review");
  const assignments = interviews.data ?? [];
  const finished = assignments.reduce(
    (n, a) => n + a.sessions.filter((s) => s.status === "completed").length,
    0,
  );
  const m = current?.metrics;

  const stages: Stage[] = [
    {
      key: "market",
      title: "Вакансии",
      href: "/market",
      value: jobs.length
        ? `${jobs.length}${real.length !== jobs.length ? `, реальных ${real.length}` : ""}`
        : "нет",
      state: jobs.length && texts ? "done" : "now",
      hint: jobs.length
        ? "Добавьте карточки с исходным текстом, чтобы цитаты подтверждались"
        : "Импортируйте вакансии региона",
    },
    {
      key: "programs",
      title: "Программа",
      href: "/programs",
      value: programs.length
        ? `${programs.length} · РО ${catalog.outcomes}`
        : "нет",
      state:
        programs.length && catalog.outcomes && !catalog.pending
          ? "done"
          : "todo",
      hint: catalog.pending
        ? "Проверьте импортированный документ"
        : "Загрузите программу и проверьте результаты обучения",
    },
    {
      key: "analysis",
      title: "Анализ",
      href: "/analysis",
      value: current
        ? current.is_stale
          ? "устарел"
          : stamp(current).split(",")[0]
        : runs.some(active)
          ? "идёт расчёт"
          : "не запускался",
      state: current && !current.is_stale ? "done" : "todo",
      hint: current?.is_stale
        ? "Данные изменились. Запустите анализ заново"
        : "Запустите анализ и подтвердите доказательства",
    },
    {
      key: "curriculum",
      title: "Изменения",
      href: "/curriculum",
      value: changes.length
        ? `${changes.length}${review.length ? `, на согласовании ${review.length}` : ""}`
        : "нет",
      state: changes.some((c) => c.status === "approved") ? "done" : "todo",
      hint: "Подготовьте изменение по подтверждённому дефициту",
    },
    {
      key: "interview",
      title: "Собеседования",
      href: "/interview",
      value: assignments.length
        ? `${assignments.length}, завершено ${finished}`
        : "нет",
      state: finished ? "done" : "todo",
      hint: "Назначьте практическое задание из утверждённой версии",
    },
  ];
  const next = stages.find((s) => s.state !== "done");
  if (next) next.state = "now";

  const rows = results.data?.rows ?? [];
  const gaps = rows
    .filter((r) => r.gap != null && r.gap > 0)
    .sort((a, b) => Number(b.gap) - Number(a.gap))
    .slice(0, 6);
  const candidates = new Set(
    curriculum.data?.candidates.map((c) => c.result_id) ?? [],
  );

  return (
    <>
      <section className="panel overflow-hidden">
        <ol className="stages">
          {stages.map((s, i) => (
            <li key={s.key} className={s.state}>
              <Link href={s.href}>
                <span className="step">{i + 1}</span>
                <span className="min-w-0">
                  <b>{s.title}</b>
                  <small>{s.value}</small>
                </span>
              </Link>
            </li>
          ))}
        </ol>
        {next && writable && (
          <div className="flex flex-wrap items-center gap-3 border-t bg-slate-50 px-4 py-2.5 text-[13px]">
            <span className="text-slate-600">Следующий шаг</span>
            <b className="font-medium">{next.hint}</b>
            <Link className="text-link ml-auto" href={next.href}>
              Открыть «{next.title}» <ArrowRight />
            </Link>
          </div>
        )}
      </section>

      <div className="metrics">
        <Link href="/analysis" className="metric lead">
          Индекс соответствия
          <strong>{m ? metric(m.alignment) : "—"}</strong>
          <small>
            {current?.program_title
              ? "по программе «" + current.program_title + "»"
              : current
                ? "программа не выбрана"
                : "анализ не запускался"}
          </small>
        </Link>
        <Link href="/analysis" className="metric">
          Дефициты
          <strong>{m && m.known ? m.gaps : "—"}</strong>
          <small>
            {m ? `оценено ${m.known} из ${m.skills} компетенций` : "нет данных"}
          </small>
        </Link>
        <Link href="/market" className="metric">
          Вакансии в выборке
          <strong>{m ? m.vacancies : jobs.length}</strong>
          <small>
            {m?.small_sample
              ? "малая выборка, выводы ограничены"
              : `в проекте ${jobs.length}`}
          </small>
        </Link>
        <Link href="/curriculum" className="metric">
          На согласовании
          <strong>{curriculum.data ? review.length : "—"}</strong>
          <small>предложений по программе</small>
        </Link>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>Востребованность и покрытие</h2>
            {current && (
              <span className="text-xs text-slate-500">
                Анализ от {stamp(current)}
              </span>
            )}
          </div>
          {current ? (
            rows.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Компетенция</th>
                      <th className="w-[30%]">Спрос</th>
                      <th className="w-[30%]">Покрытие</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...rows]
                      .sort((a, b) => b.demand - a.demand)
                      .slice(0, 8)
                      .map((r) => (
                        <tr key={r.id}>
                          <td>
                            <Link
                              className="job font-normal"
                              href={
                                "/analysis?skill=" + encodeURIComponent(r.name)
                              }
                            >
                              {r.name}
                            </Link>
                          </td>
                          <td>
                            <span className="meter">
                              <i>
                                <b style={{ width: r.demand * 100 + "%" }} />
                              </i>
                              {pct(r.demand)}
                            </span>
                          </td>
                          <td>
                            <span
                              className={
                                "meter cover" +
                                (r.coverage == null ? " unknown" : "")
                              }
                            >
                              <i>
                                <b
                                  style={{
                                    width: (r.coverage ?? 0) * 100 + "%",
                                  }}
                                />
                              </i>
                              {pct(r.coverage)}
                            </span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="center">
                {results.isLoading
                  ? "Загрузка результатов…"
                  : "В выборке нет подтверждённых обязательных навыков."}
              </p>
            )
          ) : (
            <CatalogRank jobs={jobs} catalog={catalog} />
          )}
          {current && rows.some((r) => r.coverage == null) && (
            <p className="border-t px-4 py-2 text-xs text-slate-500">
              Штриховка означает, что покрытие неизвестно: нет программы или
              подтверждённого совпадения.
            </p>
          )}
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>Приоритетные дефициты</h2>
            <Link className="text-link" href="/curriculum">
              Учебные модули <ArrowRight />
            </Link>
          </div>
          {gaps.length ? (
            <ol>
              {gaps.map((g) => (
                <li
                  key={g.id}
                  className="flex items-center gap-3 border-t px-4 py-2.5 first:border-0"
                >
                  <span
                    className={
                      "gap-score " + ((g.gap ?? 0) >= 0.5 ? "critical" : "")
                    }
                    title="Приоритет из 100"
                  >
                    {score(g.gap)}
                  </span>
                  <span className="min-w-0 grow">
                    <Link
                      className="block text-[13px] font-medium hover:underline"
                      href={"/analysis?skill=" + encodeURIComponent(g.name)}
                    >
                      {g.name}
                    </Link>
                    <span className="text-xs text-slate-500">
                      Спрос {pct(g.demand)}, покрытие {pct(g.coverage)}
                    </span>
                  </span>
                  {candidates.has(g.id) && (
                    <Link
                      className="text-link"
                      href={"/curriculum?result=" + g.id}
                    >
                      Изменить
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="px-4 py-6 text-[13px] text-slate-500">
              {!current
                ? "Дефициты рассчитываются после анализа с выбранной программой."
                : !current.program_title
                  ? "Последний анализ выполнен без программы, поэтому покрытие не оценивалось."
                  : m?.known
                    ? "Среди оценённых компетенций дефицитов нет."
                    : "Покрытие пока неизвестно. Подтвердите сопоставления в анализе."}
            </p>
          )}
        </section>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>Последние анализы</h2>
            <Link className="text-link" href="/analysis">
              Все запуски <ArrowRight />
            </Link>
          </div>
          {runs.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Запуск</th>
                    <th className="hide-sm">Выборка</th>
                    <th className="text-right">Индекс</th>
                    <th>Состояние</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.slice(0, 5).map((r, i) => (
                    <tr key={r.id}>
                      <td className="num whitespace-nowrap">
                        №{runs.length - i}{" "}
                        <span className="text-slate-500">{stamp(r)}</span>
                      </td>
                      <td className="hide-sm">{scope(r)}</td>
                      <td className="num text-right">
                        {metric(r.metrics.alignment)}
                      </td>
                      <td>
                        <RunState r={r} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-4 py-6 text-[13px] text-slate-500">
              Запусков пока нет. Настройте выборку в разделе «Анализ
              компетенций».
            </p>
          )}
        </section>

        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>Требует внимания</h2>
          </div>
          <Attention
            items={[
              catalog.pending > 0 && {
                icon: FileWarning,
                text: `Импорт ожидает проверки: ${catalog.pending}`,
                href: "/programs",
              },
              current?.is_stale && {
                icon: RefreshCw,
                text: "Данные изменились после последнего анализа",
                href: "/analysis",
              },
              review.length > 0 && {
                icon: GitPullRequest,
                text: `Предложения ждут решения: ${review.length}`,
                href: "/curriculum",
              },
              changes.some((c) => c.status === "changes_requested") && {
                icon: GitPullRequest,
                text: "Есть предложения, возвращённые на доработку",
                href: "/curriculum",
              },
              changes.some((c) => c.conflict) && {
                icon: CircleAlert,
                text: "Черновик устарел из-за изменений программы",
                href: "/curriculum",
              },
              jobs.length > 0 &&
                !texts && {
                  icon: FileWarning,
                  text: "У вакансий нет исходного текста, цитаты не подтвердятся",
                  href: "/market",
                },
              m?.small_sample && {
                icon: CircleAlert,
                text: `Малая выборка: ${m.vacancies} вакансий. Выводы предварительные`,
                href: "/market",
              },
            ]}
          />
        </section>
      </div>
    </>
  );
}

function RunState({ r }: { r: Run }) {
  if (active(r))
    return (
      <span className="tag warn">
        <Clock3 size={12} />
        {r.progress}%
      </span>
    );
  if (r.error) return <span className="tag bad">Ошибка</span>;
  if (r.is_stale) return <span className="tag warn">Устарел</span>;
  return <span className="tag ok">Готов</span>;
}

function Attention({
  items,
}: {
  items: (
    | false
    | undefined
    | null
    | { icon: typeof CircleAlert; text: string; href: string }
  )[];
}) {
  const list = items.filter((x) => !!x);
  if (!list.length)
    return (
      <p className="flex items-center gap-2 px-4 py-6 text-[13px] text-slate-600">
        <CircleCheck size={16} className="text-teal-500" />
        Задач, требующих вмешательства, нет.
      </p>
    );
  return (
    <ul>
      {list.map(({ icon: Icon, text, href }) => (
        <li key={text}>
          <Link href={href} className="line text-[13px]">
            <Icon className="!text-amber-700" />
            {text}
            <ArrowRight />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CatalogRank({ jobs, catalog }: { jobs: Vacancy[]; catalog: Catalog }) {
  const counts = new Map<string, number>();
  for (const skills of Object.values(catalog.links))
    for (const s of skills) counts.set(s, (counts.get(s) ?? 0) + 1);
  const ranked = catalog.skills
    .map((name) => ({ name, count: counts.get(name) ?? 0 }))
    .filter((s) => s.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
  if (!ranked.length)
    return (
      <p className="px-4 py-6 text-[13px] text-slate-500">
        Компетенции появятся после первого анализа вакансий.
      </p>
    );
  return (
    <div className="grid gap-2.5 p-4">
      <p className="text-xs text-slate-500">
        Анализ не запускался. Частота навыков в каталоге проекта, из{" "}
        {jobs.length} вакансий:
      </p>
      {ranked.map((s) => (
        <div
          key={s.name}
          className="grid grid-cols-[minmax(0,1fr)_40%] gap-3 text-[13px]"
        >
          <span className="truncate">{s.name}</span>
          <span className="meter">
            <i>
              <b
                style={{ width: (100 * s.count) / (jobs.length || 1) + "%" }}
              />
            </i>
            {s.count}
          </span>
        </div>
      ))}
    </div>
  );
}
