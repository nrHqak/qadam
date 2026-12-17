"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ArrowRight,
  GitPullRequest,
  History,
  CheckCircle2,
} from "lucide-react";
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
        <div key={i} className="border-l-2 border-teal-600 pl-3">
          <b>
            [{i + 1}] {m.employer}
          </b>{" "}
          · {m.title}{" "}
          {m.source_url && (
            <a
              className="text-primary"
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
            <div className="rounded-lg bg-slate-50 p-3" key={i}>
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
              placeholder="Уточните перед согласованием"
            />
          </label>
          <label>
            Доступные ресурсы
            <textarea
              name="equipment"
              placeholder="По одному на строку"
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
            <details key={m.id} className="rounded-lg border p-4">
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
                  className="text-primary font-medium"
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
  const [focus] = useState(() =>
    new URLSearchParams(window.location.search).get("result"),
  );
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
      <div className="flex flex-wrap gap-2">
        {tabs.map(({ key, title, n, Icon }) => (
          <Button
            key={key}
            variant={view === key ? "default" : "outline"}
            onClick={() => browse(key)}
          >
            <Icon />
            {title} · {n}
          </Button>
        ))}
      </div>
      {old && (
        <div className="panel p-4">
          Выберите повторно подтверждённый дефицит для обновления черновика.{" "}
          <Button variant="link" onClick={() => rebase(undefined)}>
            Отменить
          </Button>
        </div>
      )}
      {view === "gaps" && (
        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <h2>Подтверждённые дефициты</h2>
            <Link className="text-link" href="/analysis">
              К анализу <ArrowRight size={16} />
            </Link>
          </div>
          {!filtered.length ? (
            <div className="grid justify-items-center gap-4 border-t px-5 py-10 text-center">
              <i className="square tone0">
                <BookOpen />
              </i>
              <h2>Для рекомендаций нужен подтверждённый дефицит</h2>
              <p className="max-w-lg text-sm text-slate-500">
                Выберите программу в анализе компетенций, проверьте цитаты и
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
                  "grid items-center gap-4 border-t p-5 md:grid-cols-[1fr_auto] " +
                  (focus === g.result_id ? "bg-teal-50/60" : "")
                }
              >
                <div className="grid min-w-0 gap-2 wrap-anywhere">
                  <span className="text-xs text-slate-500">
                    {g.demo ? "Демо" : "Рынок"} · {when(g.created)} ·{" "}
                    {g.program_title}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2>{g.name}</h2>
                    <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
                      Приоритет {score(g.gap)}
                    </span>
                  </div>
                  <p>{g.reason}</p>
                  <div className="text-xs text-slate-500">
                    Спрос {pct(g.demand)} · Покрытие {pct(g.coverage)} ·{" "}
                    {g.curriculum[0]?.module_name ?? "Модуль выбирает методист"}
                  </div>
                  <details className="text-sm">
                    <summary className="mb-2 cursor-pointer text-primary">
                      Основания
                    </summary>
                    <Evidence gap={g} />
                  </details>
                </div>
                {writable && (
                  <Button onClick={() => select(g)}>
                    Подготовить изменение <ArrowRight />
                  </Button>
                )}
              </article>
            ))
          )}
        </section>
      )}
      {view === "changes" && (
        <section className="panel">
          <h2 className="p-5">Предложения и согласование</h2>
          {!changes.length && (
            <p className="border-t p-5 text-slate-500">
              Создайте черновик из подтверждённого дефицита.
            </p>
          )}
          {changes.map((c) => (
            <button
              className="flex w-full flex-wrap items-center justify-between gap-3 border-t p-5 text-left hover:bg-slate-50"
              key={c.id}
              onClick={() => open(c.id)}
            >
              <span>
                <b>{c.name}</b>
                <span className="mt-1 block text-sm text-slate-500">
                  {c.module} · {when(c.updated_at)}
                </span>
              </span>
              <span className="flex items-center gap-2 text-primary">
                {c.conflict ? "Конфликт версии" : states[c.status]}
                <ArrowRight size={16} />
              </span>
            </button>
          ))}
        </section>
      )}
      {view === "versions" && (
        <section className="panel">
          <h2 className="p-5">Версии образовательных программ</h2>
          {!versions.length && (
            <p className="border-t p-5 text-slate-500">
              Исходная версия сохранится при создании первого черновика.
            </p>
          )}
          {versions.map((v) => {
            const c = changes.find((c) => c.approved_version_id === v.id);
            return (
              <div
                key={v.id}
                className="flex flex-wrap items-center gap-4 border-t p-5"
              >
                <CheckCircle2 size={18} className="text-primary" />
                <div className="mr-auto">
                  <b>
                    Версия {v.number} · {v.title}
                  </b>
                  <div className="text-xs text-slate-500">
                    {when(v.created_at)} ·{" "}
                    {c ? "Утверждена" : "Исходный снимок"}
                  </div>
                </div>
                <Button variant="outline" onClick={() => see(v.id)}>
                  Содержание
                </Button>
                {c && (
                  <Button onClick={() => open(c.id)}>
                    Изменения и экспорт
                  </Button>
                )}
              </div>
            );
          })}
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
