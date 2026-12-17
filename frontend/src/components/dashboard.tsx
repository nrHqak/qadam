import { useHistory, metric, scope, stamp } from "@/lib/analysis";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  ChevronRight,
  CircuitBoard,
  CodeXml,
  Cpu,
  Gauge,
  Layers3,
  Shapes,
  Settings2,
  Search,
} from "lucide-react";
import type { Catalog, Vacancy } from "@/lib/api";
import { date, experience } from "@/lib/ru";
import { Input } from "./ui/input";
import { Modal } from "./shell";
const Trend = dynamic(() => import("./charts"), {
  ssr: false,
  loading: () => <div className="panel center">Загрузка графика…</div>,
});
type Props = { jobs: Vacancy[]; catalog: Catalog; open: (v: Vacancy) => void };
export function Overview({
  pid,
  jobs,
  catalog,
  programs,
  open,
}: Props & { programs: number; pid: string }) {
  const current = useHistory(pid).data?.find((r) => r.status === "completed");
  const selected = jobs.filter(
    (j) =>
      j.is_demo === (current?.parameters.demo ?? jobs.every((v) => v.is_demo)),
  );
  const ids = new Set(selected.map((j) => j.id));
  const imported = jobs.filter((j) => !j.is_demo && j.imported_at);
  const ready =
    jobs.some((j) => !j.is_demo && j.raw_text) &&
    catalog.outcomes > 0 &&
    !catalog.pending;
  const [all, setAll] = useState(false);
  const counts = new Map<string, number>();
  for (const [id, skills] of Object.entries(catalog.links))
    if (ids.has(id))
      for (const s of skills) counts.set(s, (counts.get(s) ?? 0) + 1);
  const ranked = catalog.skills
    .map((name) => ({ name, count: counts.get(name) ?? 0 }))
    .sort((a, b) => b.count - a.count);
  function bar({ name, count }: { name: string; count: number }) {
    return (
      <div key={name} className="bar">
        <div className="flex justify-between gap-2">
          <span>{name}</span>
          <strong>{count}</strong>
        </div>
        <div className="track">
          <div
            style={{ width: (100 * count) / (selected.length || 1) + "%" }}
          />
        </div>
      </div>
    );
  }
  const stats = [
    {
      label: "Вакансии",
      n: jobs.length,
      Icon: BriefcaseBusiness,
      href: "/market",
    },
    { label: "Компетенции", n: catalog.skills.length, Icon: Shapes },
    { label: "Программы", n: programs, Icon: BookOpen, href: "/programs" },
    {
      label: "Учебные модули",
      n: catalog.modules.length,
      Icon: Layers3,
      href: "/curriculum",
    },
  ];
  return (
    <>
      <div className="stats">
        {stats.map(({ label, n, Icon, href }, i) => {
          const body = (
            <>
              <i className={"square tone" + i}>
                <Icon />
              </i>
              <span>
                {label}
                <strong>{n}</strong>
              </span>
              <ArrowUpRight className="stat-arrow" size={16} />
            </>
          );
          return href ? (
            <Link className="panel stat" key={label} href={href}>
              {body}
            </Link>
          ) : (
            <button
              key={label}
              className="panel stat"
              onClick={() => setAll(true)}
            >
              {body}
            </button>
          );
        })}
      </div>
      <section className="panel readiness">
        <strong>Данные проекта</strong>
        <span>
          Импортировано <b>{imported.length}</b>
        </span>
        <span>
          Источники <b>{new Set(imported.map((j) => j.source)).size}</b>
        </span>
        <span>
          Документы <b>{catalog.documents}</b>
        </span>
        <span className={"tag " + (ready ? "completed" : "review_required")}>
          {ready
            ? "Данные готовы"
            : catalog.pending
              ? "На проверке · " + catalog.pending
              : !jobs.some((j) => !j.is_demo && j.raw_text)
                ? "Нужны тексты вакансий"
                : "Нужны результаты обучения"}
        </span>
      </section>
      <Link
        href="/analysis"
        className="panel flex items-center flex-wrap gap-3 px-5 py-4 hover:border-teal-300"
      >
        <strong>Анализ компетенций</strong>
        {current ? (
          <>
            <span className="text-xs text-slate-500">
              {scope(current)} · {stamp(current)}
            </span>
            {current.is_stale ? (
              <span className="tag review_required">Данные изменились</span>
            ) : (
              <>
                <span>
                  Вакансии <b>{current.metrics.vacancies}</b>
                </span>
                <span>
                  Покрытие известно{" "}
                  <b>
                    {current.metrics.known}/{current.metrics.skills}
                  </b>
                </span>
                <span>
                  Индекс{" "}
                  <b className="text-primary">
                    {metric(current.metrics.alignment)}
                  </b>
                </span>
              </>
            )}
          </>
        ) : (
          <span className="text-slate-500">Настроить выборку</span>
        )}
        <ArrowRight className="ml-auto text-primary" size={18} />
      </Link>
      <div className="charts">
        <Trend jobs={jobs} />
        <section className="panel chart">
          <div className="panel-head">
            <h2>Топ компетенций {selected[0]?.is_demo ? "· Демо" : ""}</h2>
            <button className="text-link" onClick={() => setAll(true)}>
              Все <ArrowRight />
            </button>
          </div>
          {ranked.some((s) => s.count) ? (
            <div className="bars">
              {ranked
                .filter((s) => s.count)
                .slice(0, 5)
                .map(bar)}
            </div>
          ) : (
            <p className="center">Нет связанных компетенций</p>
          )}
        </section>
      </div>
      <Vacancies jobs={jobs} open={open} catalog={catalog} recent />
      {all && (
        <Modal title="Компетенции проекта" close={() => setAll(false)}>
          <p>
            Число вакансий, в которых отмечена компетенция, из {selected.length}
            .
          </p>
          {ranked.length ? ranked.map(bar) : <p>Каталог пока пуст</p>}
        </Modal>
      )}
    </>
  );
}
const jobIcons = [Cpu, Gauge, CodeXml, CircuitBoard, Settings2];
export function Vacancies({
  jobs,
  open,
  recent,
  catalog,
}: Props & { recent?: boolean }) {
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("");
  const [source, setSource] = useState("");
  const [exp, setExp] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const filtered = recent
    ? jobs.slice(0, 5)
    : jobs
        .filter(
          (v) =>
            (!region || v.region === region) &&
            (!source || v.source === source) &&
            (!exp || v.experience === exp) &&
            (!from || (v.published_at && v.published_at >= from)) &&
            (!to || (v.published_at && v.published_at <= to)),
        )
        .filter((v) =>
          [v.title, v.employer, v.city, ...(catalog.links[v.id] ?? [])]
            .join(" ")
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
        );
  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        {recent ? (
          <>
            <h2>Последние вакансии</h2>
            <Link className="text-link" href="/market">
              Все вакансии <ArrowRight />
            </Link>
          </>
        ) : (
          <>
            <h2>Вакансии · {filtered.length}</h2>
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3 top-2.5 text-slate-500"
              />
              <Input
                type="search"
                className="pl-9"
                placeholder="Поиск вакансий"
                aria-label="Поиск вакансий"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </>
        )}
      </div>
      {!recent && (
        <div className="filters">
          <label>
            Регион
            <select value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">Все регионы</option>
              {[...new Set(jobs.map((j) => j.region))].map(
                (x) => x && <option key={x}>{x}</option>,
              )}
            </select>
          </label>
          <label>
            Источник
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">Все источники</option>
              {[...new Set(jobs.map((j) => j.source))].map((x) => (
                <option key={x} value={x}>
                  {sourceName(x)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Опыт
            <select value={exp} onChange={(e) => setExp(e.target.value)}>
              <option value="">Любой</option>
              {Object.entries(experience).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Публикация с
            <Input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            По
            <Input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <button
            className="text-link"
            onClick={() => {
              setRegion("");
              setSource("");
              setExp("");
              setFrom("");
              setTo("");
              setSearch("");
            }}
          >
            Сбросить
          </button>
        </div>
      )}
      {filtered.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Вакансия</th>
                <th>Работодатель</th>
                <th>Город</th>
                <th>Опыт работы</th>
                <th>{recent ? "Добавлена" : "Публикация"}</th>
                <th aria-label="Открыть" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((v, i) => {
                const Icon = jobIcons[i % jobIcons.length];
                return (
                  <tr key={v.id} onClick={() => open(v)}>
                    <td>
                      <button className="job">
                        <i className={"square tone" + (i % 5)}>
                          <Icon />
                        </i>
                        {v.title}
                        {v.is_demo && (
                          <small aria-hidden="true" className="demo-mark">
                            Демо
                          </small>
                        )}
                      </button>
                    </td>
                    <td>
                      {v.employer}
                      {!recent && (
                        <small className="block text-slate-500">
                          {sourceName(v.source)}
                        </small>
                      )}
                    </td>
                    <td>{v.city || v.region || "—"}</td>
                    <td>
                      <span className="badge">
                        {v.experience ? experience[v.experience] : "—"}
                      </span>
                    </td>
                    <td>
                      {recent
                        ? date(v.created_at)
                        : v.published_at
                          ? date(v.published_at)
                          : "—"}
                    </td>
                    <td>
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="center">
          {jobs.length ? "Ничего не найдено" : "В проекте пока нет вакансий"}
        </p>
      )}
    </section>
  );
}

function sourceName(name: string) {
  return (
    (
      {
        demo: "Демо",
        manual: "Вручную",
        text: "Текст",
        csv: "CSV",
        json: "JSON",
      } as Record<string, string>
    )[name] || name
  );
}
