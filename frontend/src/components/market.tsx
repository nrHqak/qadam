import { useDeferredValue, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  PencilLine,
  Search,
  X,
} from "lucide-react";
import type { Catalog, Vacancy } from "@/lib/api";
import { date, experience } from "@/lib/ru";
import { param, useMedia } from "@/lib/hooks";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { Modal } from "./shell";
import { Pipeline } from "./pipeline";

export function sourceName(name: string) {
  return (
    (
      {
        demo: "Демо",
        manual: "Вручную",
        text: "Текст",
        csv: "CSV",
        json: "JSON",
        enbek: "Enbek.kz",
      } as Record<string, string>
    )[name] || name
  );
}
function salary(v: Vacancy) {
  const f = (n: number) => n.toLocaleString("ru-RU");
  if (v.salary_min && v.salary_max)
    return f(v.salary_min) + "–" + f(v.salary_max) + " ₸";
  if (v.salary_min) return "от " + f(v.salary_min) + " ₸";
  if (v.salary_max) return "до " + f(v.salary_max) + " ₸";
  return null;
}

type Props = {
  pid: string;
  jobs: Vacancy[];
  catalog: Catalog;
  writable: boolean;
  edit: (v: Vacancy) => void;
};

export function Market({ pid, jobs, catalog, writable, edit }: Props) {
  const [search, setSearch] = useState("");
  const term = useDeferredValue(search.trim().toLowerCase());
  const [region, setRegion] = useState("");
  const [source, setSource] = useState("");
  const [exp, setExp] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, select] = useState(() => param("vacancy") ?? "");
  const narrow = useMedia("(max-width: 960px)");
  const filtered = jobs.filter(
    (v) =>
      (!region || v.region === region) &&
      (!source || v.source === source) &&
      (!exp || v.experience === exp) &&
      (!from || (v.published_at && v.published_at >= from)) &&
      (!to || (v.published_at && v.published_at <= to)) &&
      (!term ||
        [v.title, v.employer, v.city, ...(catalog.links[v.id] ?? [])]
          .join(" ")
          .toLowerCase()
          .includes(term)),
  );
  const filtering = !!(search || region || source || exp || from || to);
  const current = jobs.find((v) => v.id === selected);
  const detail = current && (
    <VacancyDetail
      v={current}
      skills={catalog.links[current.id] ?? []}
      writable={writable}
      edit={() => edit(current)}
      close={narrow ? undefined : () => select("")}
    />
  );
  return (
    <>
      <div className="toolbar">
        <p className="grow text-[13px] text-slate-600">
          {jobs.length
            ? `${jobs.length} в проекте · ${jobs.filter((j) => j.is_demo).length} демо · ${new Set(jobs.map((j) => j.source)).size} источн.`
            : "Вакансий пока нет"}
        </p>
        <Pipeline pid={pid} jobs={jobs} writable={writable} />
      </div>
      <div className={current && !narrow ? "split" : "grid"}>
        <section className="panel overflow-hidden">
          <div className="filters">
            <label>
              Поиск
              <span className="relative">
                <Search
                  size={15}
                  className="pointer-events-none absolute top-2 left-2.5 text-slate-400"
                />
                <Input
                  type="search"
                  className="h-8 pl-8"
                  placeholder="Должность, работодатель, навык…"
                  aria-label="Поиск вакансий"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </span>
            </label>
            <label>
              Регион
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              >
                <option value="">Все</option>
                {[...new Set(jobs.map((j) => j.region))].map(
                  (x) => x && <option key={x}>{x}</option>,
                )}
              </select>
            </label>
            <label>
              Источник
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="">Все</option>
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
              по
              <Input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <Button
              variant="ghost"
              size="sm"
              disabled={!filtering}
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
            </Button>
          </div>
          <div className="flex items-center justify-between px-4 py-2 text-xs text-slate-500">
            <span aria-live="polite">
              {filtering
                ? `Найдено ${filtered.length} из ${jobs.length}`
                : `Все вакансии · ${jobs.length}`}
            </span>
            <span className="max-sm:hidden">
              Выберите строку, чтобы открыть текст и требования
            </span>
          </div>
          {filtered.length ? (
            <div className="table-wrap max-h-[calc(100dvh-250px)] min-h-60">
              <table>
                <thead>
                  <tr>
                    <th>Вакансия и работодатель</th>
                    <th className="hide-sm">Город</th>
                    <th className="hide-sm">Опыт</th>
                    <th className="hide-sm">Публикация</th>
                    <th>Источник</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((v) => (
                    <tr
                      key={v.id}
                      className="row"
                      aria-selected={v.id === selected}
                      onClick={() => select(v.id)}
                    >
                      <td className="min-w-56">
                        <button
                          className="job"
                          onClick={(e) => {
                            e.stopPropagation();
                            select(v.id);
                          }}
                        >
                          {v.title}
                        </button>
                        <span className="mt-0.5 block text-xs text-slate-500">
                          {v.employer}
                        </span>
                      </td>
                      <td className="hide-sm">{v.city || v.region || "—"}</td>
                      <td className="hide-sm whitespace-nowrap">
                        {v.experience ? experience[v.experience] : "—"}
                      </td>
                      <td className="hide-sm num whitespace-nowrap">
                        {v.published_at ? date(v.published_at) : "—"}
                      </td>
                      <td>
                        {v.is_demo ? (
                          <span className="demo-mark">Демо</span>
                        ) : (
                          <span className="text-xs whitespace-nowrap text-slate-600">
                            {sourceName(v.source)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">
              <h2>
                {jobs.length
                  ? "Под фильтры ничего не подходит"
                  : "В проекте пока нет вакансий"}
              </h2>
              <p>
                {jobs.length
                  ? "Измените условия поиска или сбросьте фильтры."
                  : writable
                    ? "Импортируйте карточки из файла, по ссылке Enbek.kz или вставьте текст вакансии."
                    : "Вакансии появятся после импорта редактором проекта."}
              </p>
            </div>
          )}
        </section>
        {current && !narrow && (
          <aside className="panel detail" aria-label="Карточка вакансии">
            {detail}
          </aside>
        )}
      </div>
      {current && narrow && (
        <Modal sheet title="Вакансия" close={() => select("")}>
          {detail}
        </Modal>
      )}
    </>
  );
}

function VacancyDetail({
  v,
  skills,
  writable,
  edit,
  close,
}: {
  v: Vacancy;
  skills: string[];
  writable: boolean;
  edit: () => void;
  close?: () => void;
}) {
  const facts: [string, string | null][] = [
    ["Город и регион", [v.city, v.region].filter(Boolean).join(", ") || null],
    ["Квалификация", v.qualification],
    ["Опыт", v.experience ? experience[v.experience] : null],
    ["Занятость", v.employment_type],
    ["Зарплата", salary(v)],
    ["Публикация", v.published_at ? date(v.published_at) : null],
    ["Импорт", v.imported_at ? date(v.imported_at) : null],
    ["Внешний ID", v.external_id],
  ];
  return (
    <>
      <div className="detail-head">
        <div className="min-w-0">
          <h2 className="wrap-anywhere">{v.title}</h2>
          <p className="mt-0.5 text-[13px] text-slate-600">{v.employer}</p>
        </div>
        {close && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Закрыть"
            onClick={close}
            className="-mr-1"
          >
            <X />
          </Button>
        )}
      </div>
      <div className="detail-body">
        <div className="flex flex-wrap items-center gap-2">
          {v.is_demo ? (
            <span className="demo-mark">Демо</span>
          ) : (
            <span className="tag">{sourceName(v.source)}</span>
          )}
          {v.source_url && (
            <a
              className="text-link"
              target="_blank"
              rel="noopener noreferrer"
              href={v.source_url}
            >
              Первоисточник ↗
            </a>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
          {facts.map(
            ([k, value]) =>
              value && (
                <div key={k} className="min-w-0">
                  <dt className="field-label">{k}</dt>
                  <dd className="wrap-anywhere">{value}</dd>
                </div>
              ),
          )}
        </dl>
        <div>
          <div className="field-label">Компетенции в каталоге проекта</div>
          {skills.length ? (
            <div className="chips">
              {skills.map((s) => (
                <Link
                  key={s}
                  className="chip"
                  href={"/analysis?skill=" + encodeURIComponent(s)}
                  title="Открыть в анализе компетенций"
                >
                  {s}
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-slate-500">
              Связи появятся после анализа компетенций по этой выборке.
            </p>
          )}
        </div>
        {(
          [
            ["Требования", v.requirements],
            ["Обязанности", v.responsibilities],
            ["Описание", v.description],
          ] as const
        ).map(
          ([k, text]) =>
            text && (
              <div key={k}>
                <div className="field-label">{k}</div>
                <p className="text-[13px] leading-relaxed whitespace-pre-line">
                  {text}
                </p>
              </div>
            ),
        )}
        <div>
          <div className="field-label">Исходный текст</div>
          {v.raw_text ? (
            <div className="source-text">{v.raw_text}</div>
          ) : (
            <p className="note warn">
              Исходного текста нет. Анализ опирается только на поля карточки,
              цитаты уйдут на сверку.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 border-t pt-3">
          <Button size="sm" variant="outline" onClick={edit}>
            <PencilLine />
            {writable ? "Редактировать" : "Все поля"}
          </Button>
          <Button size="sm" variant="ghost" asChild>
            <Link href="/analysis">
              <ChartNoAxesCombined />
              Анализ компетенций
              <ArrowUpRight />
            </Link>
          </Button>
        </div>
      </div>
    </>
  );
}
