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
  jobs,
  catalog,
  programs,
  open,
}: Props & { programs: number }) {
  const [all, setAll] = useState(false);
  const counts = new Map<string, number>();
  for (const skills of Object.values(catalog.links))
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
          <div style={{ width: (100 * count) / (jobs.length || 1) + "%" }} />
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
      <div className="charts">
        <Trend jobs={jobs} />
        <section className="panel chart">
          <div className="panel-head">
            <h2>Топ компетенций</h2>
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
            Число вакансий, в которых отмечена компетенция, из {jobs.length}.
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
  const filtered = recent
    ? jobs.slice(0, 5)
    : jobs.filter((v) =>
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
      {filtered.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Вакансия</th>
                <th>Работодатель</th>
                <th>Город</th>
                <th>Опыт работы</th>
                <th>Добавлена</th>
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
                      </button>
                    </td>
                    <td>{v.employer}</td>
                    <td>{v.city}</td>
                    <td>
                      <span className="badge">{experience[v.experience]}</span>
                    </td>
                    <td>{date(v.created_at)}</td>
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
