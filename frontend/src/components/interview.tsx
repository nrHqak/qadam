"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CircuitBoard,
  MessagesSquare,
  Plus,
  FlaskConical,
} from "lucide-react";
import { request, api } from "@/lib/api";
import { when } from "@/lib/curriculum";
import type { Assignment, Options, Context, Attempt } from "@/lib/interview";
import { Button } from "./ui/button";
import { Modal } from "./shell";
import { Loading } from "./providers";
import { InterviewSession } from "./interview-session";

function typeLabel(c: Context) {
  return [
    c.template ? "Стенд ПЛК" : "Текстовое · без стенда",
    c.level === "basic" ? "Базовый" : "Повышенный",
    c.demo ? "Демо" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function Background({ c }: { c: Context }) {
  return (
    <details className="text-sm text-slate-600">
      <summary className="cursor-pointer font-medium text-primary">
        {c.sources.length
          ? "Условия и источники · " + c.sources.length
          : "Условия задания"}
      </summary>
      <div className="mt-3 grid gap-2 break-words">
        {c.program && (
          <b>
            {c.program} · версия {c.version} · {c.module}
          </b>
        )}
        <p>{c.task}</p>
        {c.objectives.map((o, i) => (
          <p key={i}>{o}</p>
        ))}
        {c.criteria.length > 0 && (
          <p>Критерии задания · {c.criteria.join(", ")}</p>
        )}
        {c.sources.map((s, i) => (
          <div key={i} className="border-l-2 pl-3">
            <b>{[s.title, s.employer].filter(Boolean).join(" · ")}</b>
            <p>«{s.quote}»</p>
            {s.url && /^https?:\/\//i.test(s.url) && (
              <a
                href={s.url}
                rel="noreferrer"
                target="_blank"
                className="text-primary"
              >
                К вакансии ↗
              </a>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}

function Setup({
  data,
  initial,
  submit,
  pending,
}: {
  data: Options;
  initial: string;
  submit: (body: object) => void;
  pending: boolean;
}) {
  const tasks = data.tasks;
  const [key, select] = useState(
    initial || (tasks.length ? tasks[0].version_id + "/" + tasks[0].index : ""),
  );
  const task = tasks.find((t) => t.version_id + "/" + t.index === key);
  const [student, assign] = useState("");
  const [level, difficulty] = useState("basic");
  if (!tasks.length)
    return (
      <p>
        В этом проекте пока нет заданий из утверждённых версий.{" "}
        <Link className="text-primary" href="/curriculum">
          Перейти к учебным модулям
        </Link>
      </p>
    );
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (task)
          submit({
            version_id: task.version_id,
            index: task.index,
            student_id: student || null,
            level,
          });
      }}
    >
      <label>
        Практическое задание
        <select
          className="min-w-0 max-w-full"
          value={key}
          onChange={(e) => select(e.target.value)}
        >
          {!task && <option value={key}>Выберите доступную версию</option>}
          {tasks.map((t) => (
            <option
              key={t.version_id + t.index}
              value={t.version_id + "/" + t.index}
            >
              {t.context.program} · v{t.context.version} · {t.context.title}
            </option>
          ))}
        </select>
      </label>
      {task && (
        <>
          <b>
            {task.context.skill} ·{" "}
            {task.context.template
              ? "Стенд ПЛК"
              : "Текстовое собеседование без стенда"}
          </b>
          <Background c={task.context} />
        </>
      )}
      <label>
        Кому назначить
        <select value={student} onChange={(e) => assign(e.target.value)}>
          <option value="">Себе для проверки</option>
          {data.students.map((s) => (
            <option value={s.id} key={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Сложность
        <select value={level} onChange={(e) => difficulty(e.target.value)}>
          <option value="basic">Базовый · одна гипотеза</option>
          <option value="advanced">Повышенный · сравнение гипотез</option>
        </select>
      </label>
      <Button disabled={!task || pending}>
        {student ? "Назначить студенту" : "Создать для себя"}
      </Button>
    </form>
  );
}

export default function Interview({
  pid,
  writable,
}: {
  pid: string;
  writable: boolean;
}) {
  const root = "/projects/" + pid + "/interview-";
  const cache = useQueryClient();
  const account = useQuery({ queryKey: ["me"], queryFn: api.me });
  const storage = "qadam-attempt-" + account.data?.id + "-" + pid;
  const [sid, setId] = useState(() => sessionStorage.getItem(storage) || "");
  const [setup, open] = useState(() => {
    const url = new URLSearchParams(window.location.search);
    return writable && url.has("version")
      ? url.get("version") + "/" + url.get("index")
      : null;
  });
  const list = useQuery({
    queryKey: ["interviews", pid],
    queryFn: () => request<Assignment[]>(root + "assignments"),
    staleTime: 0,
  });
  const options = useQuery({
    queryKey: ["interview-options", pid],
    queryFn: () => request<Options>(root + "options"),
    enabled: writable,
    staleTime: 0,
  });
  const session = useQuery({
    queryKey: ["session", sid],
    queryFn: () => request<Attempt>("/interview-sessions/" + sid),
    enabled: !!sid,
    staleTime: 0,
  });
  function show(id: string) {
    sessionStorage.setItem(storage, id);
    setId(id);
    void cache.invalidateQueries({ queryKey: ["interviews", pid] });
    window.scrollTo(0, 0);
  }
  function close() {
    open(null);
    if (location.search)
      window.history.replaceState(null, "", location.pathname);
  }
  const creation = useMutation({
    mutationFn: (body: object) => request(root + "assignments", "POST", body),
    onSuccess: () => {
      close();
      show("");
    },
  });
  const start = useMutation({
    mutationFn: (id: string) =>
      request<Attempt>("/interview-assignments/" + id + "/sessions", "POST"),
    onSuccess: (s) => {
      cache.setQueryData(["session", s.id], s);
      show(s.id);
    },
  });
  const current = list.data?.find((a) => a.id === session.data?.assignment_id);
  const error = list.error || session.error || start.error || creation.error;
  const attempt = session.data;
  if (sid && setup === null)
    return (
      <>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              start.reset();
              show("");
            }}
          >
            <ArrowLeft />
            Все собеседования
          </Button>
          {attempt && (
            <div className="grow font-medium">
              {attempt.context.skill} · {typeLabel(attempt.context)}
            </div>
          )}
          {attempt && <Background c={attempt.context} />}
        </div>
        {error && <p role="alert">{error.message}</p>}
        {attempt && attempt.project_id === pid ? (
          <InterviewSession
            key={sid}
            session={attempt}
            mine={!!current?.mine}
            review={writable && current?.mine === false}
            repeat={() => start.mutate(attempt.assignment_id)}
            starting={start.isPending}
          />
        ) : (
          !error && <Loading />
        )}
      </>
    );
  return (
    <>
      <section className="panel flex flex-wrap items-center gap-3 p-5">
        <div className="grow">
          <h2>Практические задания</h2>
          <p className="mt-1 text-slate-500">
            {writable
              ? "Назначайте задания из утверждённых версий программ."
              : "Выберите задание, чтобы начать или продолжить попытку."}
          </p>
        </div>
        {options.data?.demo && (
          <Button
            variant="outline"
            disabled={creation.isPending}
            onClick={() => creation.mutate({ demo: true })}
          >
            <FlaskConical />
            Добавить демостенд
          </Button>
        )}
        {writable && (
          <Button
            onClick={() => {
              creation.reset();
              open("");
            }}
          >
            <Plus />
            Создать собеседование
          </Button>
        )}
      </section>
      {error && setup === null && <p role="alert">{error.message}</p>}
      {list.isLoading ? (
        <Loading />
      ) : list.data?.length === 0 ? (
        <div className="panel grid justify-items-center gap-3 p-10 text-center text-slate-500">
          <CircuitBoard size={40} className="text-primary" />
          <h2 className="text-slate-800">Пока нет назначений</h2>
          {options.data?.demo && (
            <p>
              Демостенд позволяет пройти диагностику конвейера без привязки к
              программе и вакансиям.
            </p>
          )}
        </div>
      ) : (
        list.data?.map((a) => {
          const c = a.context,
            Icon = c.template ? CircuitBoard : MessagesSquare;
          return (
            <section key={a.id} className="panel grid gap-3 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-xl bg-teal-50 p-3 text-primary">
                  <Icon />
                </div>
                <div className="min-w-0 grow">
                  <p className="text-xs font-medium text-primary">
                    {typeLabel(c)}
                  </p>
                  <h2>{c.title}</h2>
                </div>
                {a.mine && (
                  <Button
                    disabled={start.isPending}
                    onClick={() => start.mutate(a.id)}
                  >
                    {a.sessions.some((s) => s.status === "active")
                      ? "Продолжить"
                      : a.sessions.length
                        ? "Новая попытка"
                        : "Начать собеседование"}
                    <ArrowRight />
                  </Button>
                )}
              </div>
              <p>
                {c.skill} · {a.student}{" "}
                {c.module && " · " + c.module + " · v" + c.version}
              </p>
              <Background c={c} />
              {a.sessions
                .filter((s) => s.status === "completed")
                .map((s) => (
                  <button
                    key={s.id}
                    className="border-t pt-3 text-left text-primary"
                    onClick={() => show(s.id)}
                  >
                    Результат · {when(s.created_at)} →
                  </button>
                ))}
            </section>
          );
        })
      )}
      {setup !== null && (
        <Modal title="Создать собеседование" close={close}>
          {options.error ? (
            <p role="alert">{options.error.message}</p>
          ) : options.data ? (
            <Setup
              data={options.data}
              initial={setup}
              pending={creation.isPending}
              submit={creation.mutate}
            />
          ) : (
            <Loading />
          )}
          {creation.error && <p role="alert">{creation.error.message}</p>}
        </Modal>
      )}
    </>
  );
}
