"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ArrowRight,
  ChevronRight,
  GitPullRequest,
  History,
  CheckCircle2,
  CircleDot,
} from "lucide-react";
import { param } from "@/lib/hooks";
import { request, pipeline } from "@/lib/api";
import { pct, score } from "@/lib/analysis";
import {
  path,
  kinds,
  when,
  states,
  type Detail,
  type Gap,
  type Workspace,
  type Kind,
  type Snapshot,
  type Summary,
} from "@/lib/curriculum";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Loading } from "./providers";
import { Modal } from "./shell";
import { Proposal } from "./proposal";

type Props = { pid: string; writable: boolean };
function Evidence({ gap }: { gap: Gap }) {
  return (
    <div className="grid gap-3 text-sm">
      {gap.market.map((m, i) => (
        <div key={i} className="quote">
          <b>
            [{i + 1}] {m.employer}
          </b>{" "}
          · {m.title}{" "}
          {m.source_url && (
            <a
              className="text-link"
              target="_blank"
              rel="noreferrer"
              href={m.source_url}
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
    </div>
  );
}
function Generate({
  gap,
  pid,
  done,
  replace,
  close,
}: {
  gap: Gap;
  pid: string;
  done: (id: string) => void;
  replace?: string;
  close: () => void;
}) {
  const program = useQuery({
    queryKey: ["structure", pid, gap.program_id],
    queryFn: () => pipeline(pid).structure(gap.program_id),
    refetchOnMount: "always",
  });
  const [chosen, choose] = useState(gap.preferred_module ?? "");
  const [kind, setKind] = useState<Kind>(gap.kind);
  const mod =
    program.data?.modules.find((m) => m.id === chosen) ??
    program.data?.modules[0];
  const create = useMutation({
    mutationFn: (body: object) =>
      request<Detail>(path(pid) + "/proposals", "POST", body),
    onSuccess: (r) => done(r.id),
  });
  return (
    <Modal
      wide
      title={gap.name}
      close={() => {
        if (!create.isPending) close();
      }}
    >
      <div className="grid gap-6 md:grid-cols-2">
        <section className="grid content-start gap-3">
          <h2>Подтверждённый дефицит</h2>
          <p>{gap.reason}</p>
          <Evidence gap={gap} />
          {gap.curriculum.map((c, i) => (
            <div className="quote program" key={i}>
              <b>{c.module_name}</b>
              {c.quotes.map((q, j) => (
                <p key={j}>
                  «{q.quote}» · {q.location}
                </p>
              ))}
            </div>
          ))}
        </section>
        <form
          className="grid content-start gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            create.mutate({
              result_id: gap.result_id,
              module_id: mod?.id,
              kind,
              outcome_id: data.get("outcome") || null,
              qualification: data.get("qualification") || null,
              equipment: String(data.get("equipment") || "")
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
              replaces: replace,
            });
          }}
        >
          <h2>{gap.program_title}</h2>
          <label>
            Исходный модуль
            <select
              required
              value={mod?.id ?? ""}
              onChange={(e) => choose(e.target.value)}
            >
              {program.data?.modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} · {m.total_hours ?? "—"} ч
                </option>
              ))}
            </select>
          </label>
          <label>
            Вид изменения
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as Kind)}
            >
              {Object.entries(kinds).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {(kind === "criteria" || kind === "practice") && (
            <label>
              Результат обучения
              <select
                name="outcome"
                key={mod?.id + kind}
                defaultValue={gap.preferred_outcome ?? ""}
                required={kind === "criteria"}
              >
                <option value="">
                  {kind === "practice"
                    ? "Создать результат"
                    : "Выберите результат с практикой"}
                </option>
                {mod?.outcomes
                  .filter((o) => kind !== "criteria" || o.practical_tasks)
                  .map((o) => (
                    <option value={o.id} key={o.id}>
                      {o.description}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            Квалификация
            <Input
              name="qualification"
              maxLength={250}
              defaultValue={gap.qualification ?? ""}
              placeholder="Уточните перед согласованием…"
            />
          </label>
          <label>
            Доступные ресурсы
            <textarea
              name="equipment"
              placeholder="По одному на строку…"
              rows={2}
            />
          </label>
          <p className="text-xs">
            Откроется черновик. До утверждения программа сохранится без
            изменений.{" "}
            {replace && "Предыдущее предложение будет помечено как заменённое."}
          </p>
          {(program.error || create.error) && (
            <p role="alert">{(program.error ?? create.error)?.message}</p>
          )}
          <Button disabled={!mod || create.isPending}>
            {create.isPending ? "Подготовка…" : "Сформировать черновик"}
          </Button>
        </form>
      </div>
    </Modal>
  );
}

function VersionView({
  writable,
  pid,
  id,
  close,
}: {
  writable: boolean;
  pid: string;
  id: string;
  close: () => void;
}) {
  const query = useQuery({
    queryKey: ["snapshot", pid, id],
    queryFn: () => request<Snapshot>(path(pid) + "/versions/" + id),
  });
  const v = query.data;
  return (
    <Modal wide title={"Версия " + (v?.number ?? "")} close={close}>
      {query.error ? (
        <p role="alert">{query.error.message}</p>
      ) : !v ? (
        <Loading />
      ) : (
        <>
          <h2>{v.snapshot.title}</h2>
          {v.snapshot.modules.map((m) => (
            <details key={m.id} className="unit">
              <summary className="cursor-pointer font-medium">
                {m.title} · {m.total_hours ?? "—"} ч
              </summary>
              <p className="my-2 whitespace-pre-line">{m.description}</p>
              {v.allocations[m.id ?? ""]?.map((row, i) => (
                <div
                  className="flex justify-between gap-3 border-t py-2"
                  key={i}
                >
                  <span>
                    {row.title}{" "}
                    {row.protected
                      ? "· Защищённая"
                      : row.mandatory
                        ? "· Обязательная"
                        : ""}
                  </span>
                  <b>{row.after} ч</b>
                </div>
              ))}
              {m.outcomes.map((o) => (
                <div className="mt-3 border-t pt-3" key={o.id}>
                  <b>{o.description}</b>
                  <p>{o.practical_tasks}</p>
                  <p>{o.assessment_criteria}</p>
                </div>
              ))}
            </details>
          ))}
          <p>Практических заданий в контракте · {v.assignments.length}</p>
          {writable &&
            v.assignments.map((task, i) => (
              <div key={i} className="grid gap-2 border-t py-3">
                <b>{task.scenario_title}</b>
                <p>{task.scenario_description}</p>
                <Link
                  className="text-link"
                  href={"/interview?version=" + id + "&index=" + i}
                >
                  Создать собеседование
                </Link>
              </div>
            ))}
        </>
      )}
    </Modal>
  );
}

export default function Curriculum({ pid, writable }: Props) {
  const query = useQueryClient();
  const data = useQuery({
    queryKey: ["curriculum", pid],
    queryFn: () => request<Workspace>(path(pid)),
    refetchOnMount: "always",
  });
  const [view, setView] = useState("gaps");
  const [target, select] = useState<Gap>();
  const [version, see] = useState("");
  const [current, open] = useState("");
  const [old, rebase] = useState<Summary>();
  const [focus] = useState(() => param("result"));
  if (data.error) return <p role="alert">{data.error.message}</p>;
  if (!data.data) return <Loading />;
  const { changes, versions, candidates } = data.data;
  const summary = changes.find((x) => x.id === current);
  function browse(next: string) {
    setView(next);
    open("");
    rebase(undefined);
  }
  const filtered = candidates.filter(
    (g) =>
      !old || (g.program_id === old.program_id && g.skill_id === old.skill_id),
  );
  const tabs = [
    { key: "gaps", title: "Рекомендации", n: filtered.length, Icon: BookOpen },
    {
      key: "changes",
      title: "Предложения",
      n: changes.length,
      Icon: GitPullRequest,
    },
    { key: "versions", title: "Версии", n: versions.length, Icon: History },
  ];
  if (summary)
    return (
      <Proposal
        key={current}
        pid={pid}
        writable={writable}
        summary={summary}
        versions={versions}
        back={() => browse("changes")}
        rebase={() => {
          browse("gaps");
          rebase(summary);
        }}
      />
    );
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Разделы учебных модулей">
        {tabs.map(({ key, title, n, Icon }) => (
          <button
            key={key}
            role="tab"
            aria-selected={view === key}
            onClick={() => browse(key)}
          >
            <Icon />
            {title} · {n}
          </button>
        ))}
      </div>
      {old && (
        <div className="note warn items-center">
          Выберите повторно подтверждённый дефицит, чтобы обновить черновик «
          {old.name}».
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => rebase(undefined)}
          >
            Отменить
          </Button>
        </div>
      )}
      {view === "gaps" && (
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>Подтверждённые дефициты</h2>
            <Link className="text-link" href="/analysis">
              К анализу компетенций <ArrowRight />
            </Link>
          </div>
          {!filtered.length ? (
            <div className="empty">
              <BookOpen size={28} />
              <h2>Рекомендации появятся после подтверждения дефицита</h2>
              <p>
                В анализе компетенций выберите программу, проверьте цитаты и
                подтвердите сопоставление с известным покрытием ниже 100%.
              </p>
              <Button variant="outline" asChild>
                <Link href="/analysis">Открыть анализ</Link>
              </Button>
            </div>
          ) : (
            filtered.map((g) => (
              <article
                key={g.result_id}
                className={
                  "gap-row" + (focus === g.result_id ? " focused" : "")
                }
              >
                <span
                  className={"gap-score " + (g.gap >= 0.5 ? "critical" : "")}
                  title="Приоритет из 100"
                >
                  {score(g.gap)}
                </span>
                <div className="grid min-w-0 gap-1 wrap-anywhere">
                  <h2>{g.name}</h2>
                  <p className="text-[13px] text-slate-700">{g.reason}</p>
                  <p className="text-xs text-slate-500">
                    Спрос {pct(g.demand)} · Покрытие {pct(g.coverage)} ·{" "}
                    {g.curriculum[0]?.module_name ?? "Модуль выбирает методист"}{" "}
                    · {g.program_title} · {g.demo ? "Демо" : "Рынок"},{" "}
                    {when(g.created)}
                  </p>
                  <details className="text-[13px]">
                    <summary className="text-link cursor-pointer">
                      Основания · {g.market.length}
                    </summary>
                    <div className="mt-2">
                      <Evidence gap={g} />
                    </div>
                  </details>
                </div>
                {writable && (
                  <Button size="sm" onClick={() => select(g)}>
                    Подготовить изменение <ArrowRight />
                  </Button>
                )}
              </article>
            ))
          )}
        </section>
      )}
      {view === "changes" && (
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>Предложения и согласование</h2>
          </div>
          {!changes.length ? (
            <p className="px-4 py-6 text-[13px] text-slate-500">
              Предложений пока нет. Создайте черновик из подтверждённого
              дефицита на вкладке «Рекомендации».
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Компетенция и модуль</th>
                    <th>Статус</th>
                    <th className="hide-sm">Обновлено</th>
                    <th aria-label="Открыть" />
                  </tr>
                </thead>
                <tbody>
                  {changes.map((c) => (
                    <tr key={c.id} className="row" onClick={() => open(c.id)}>
                      <td>
                        <button className="job">{c.name}</button>
                        <span className="block text-xs text-slate-500">
                          {c.module}
                        </span>
                      </td>
                      <td>
                        <span
                          className={"tag " + (c.conflict ? "bad" : c.status)}
                        >
                          {c.conflict ? "Конфликт версии" : states[c.status]}
                        </span>
                      </td>
                      <td className="hide-sm num whitespace-nowrap text-slate-500">
                        {when(c.updated_at)}
                      </td>
                      <td className="w-8 text-slate-400">
                        <ChevronRight size={16} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {view === "versions" && (
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>Версии образовательных программ</h2>
          </div>
          {!versions.length && (
            <p className="px-4 py-6 text-[13px] text-slate-500">
              Исходная версия сохранится при создании первого черновика.
            </p>
          )}
          <ol className="timeline">
            {versions.map((v) => {
              const c = changes.find((c) => c.approved_version_id === v.id);
              return (
                <li key={v.id}>
                  {c ? (
                    <CheckCircle2 size={17} className="text-teal-500" />
                  ) : (
                    <CircleDot size={17} className="text-slate-400" />
                  )}
                  <div className="mr-auto min-w-0">
                    <b className="font-medium">
                      Версия {v.number} · {v.title}
                    </b>
                    <div className="text-xs text-slate-500">
                      {when(v.created_at)} ·{" "}
                      {c ? "Утверждена: " + c.name : "Исходный снимок"}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => see(v.id)}>
                    Содержание
                  </Button>
                  {c && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => open(c.id)}
                    >
                      Изменения и экспорт
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {version && (
        <VersionView
          writable={writable}
          pid={pid}
          id={version}
          close={() => see("")}
        />
      )}
      {target && (
        <Generate
          pid={pid}
          gap={target}
          close={() => select(undefined)}
          replace={old?.id}
          done={async (id) => {
            select(undefined);
            await query.invalidateQueries({ queryKey: ["curriculum", pid] });
            open(id);
          }}
        />
      )}
    </>
  );
}
