"use client";
import { useState } from "react";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  FileChartColumn,
} from "lucide-react";
import { request } from "@/lib/api";
import { when } from "@/lib/curriculum";
import type { Assignment, Attempt, Report } from "@/lib/interview";
import { Loading } from "./providers";
import { Button } from "./ui/button";
import { InterviewSession } from "./interview-session";

function attempts(n: number) {
  const tens = n % 100;
  const ones = n % 10;
  const word =
    tens > 10 && tens < 20
      ? "попыток"
      : ones === 1
        ? "попытка"
        : ones > 1 && ones < 5
          ? "попытки"
          : "попыток";
  return n + " " + word;
}

type Row = {
  id: string;
  assignment: Assignment;
  created_at: string;
  report?: Report;
  loading: boolean;
};

export default function Reports({
  pid,
  writable,
}: {
  pid: string;
  writable: boolean;
}) {
  const [open, setOpen] = useState("");
  const list = useQuery({
    queryKey: ["interviews", pid],
    queryFn: () =>
      request<Assignment[]>("/projects/" + pid + "/interview-assignments"),
    staleTime: 0,
  });
  const sessions =
    list.data?.flatMap((a) =>
      a.sessions
        .filter((s) => s.status === "completed")
        .map((s) => ({ id: s.id, created_at: s.created_at, assignment: a })),
    ) ?? [];
  sessions.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const reports = useQueries({
    queries: sessions.map((s) => ({
      queryKey: ["assessment", s.id],
      queryFn: () =>
        request<Report>("/interview-sessions/" + s.id + "/assessment"),
      staleTime: 30000,
    })),
  });
  const rows: Row[] = sessions.map((s, i) => ({
    ...s,
    report: reports[i]?.data,
    loading: !!reports[i]?.isLoading,
  }));
  if (list.error) return <p role="alert">{list.error.message}</p>;
  if (!list.data) return <Loading />;
  const selected = rows.find((r) => r.id === open);
  if (selected)
    return (
      <Detail
        row={selected}
        writable={writable}
        back={() => {
          setOpen("");
          void list.refetch();
        }}
      />
    );
  if (!rows.length)
    return (
      <section className="panel empty">
        <FileChartColumn size={28} />
        <h2>Завершённых собеседований пока нет</h2>
        <p>
          Отчёт появится, когда студент или вы сами пройдёте практическое
          собеседование до конца. В нём видно итоговый балл, измерения, ответы и
          проверку преподавателя.
        </p>
        <Link className="text-link" href="/interview">
          К собеседованиям <ArrowRight />
        </Link>
      </section>
    );

  const scored = rows.filter((r) => r.report && r.report.assessed_max);
  const waiting = rows.filter((r) => r.report && !r.report.reviewed).length;
  const average = scored.length
    ? Math.round(
        (100 *
          scored.reduce(
            (n, r) => n + r.report!.score / r.report!.assessed_max,
            0,
          )) /
          scored.length,
      )
    : null;
  const bySkill = new Map<string, Row[]>();
  for (const r of rows) {
    const k = r.assignment.context.skill;
    bySkill.set(k, [...(bySkill.get(k) ?? []), r]);
  }
  return (
    <>
      <div className="metrics">
        <div className="lead">
          Завершённые попытки<strong>{rows.length}</strong>
          <small>в этом проекте</small>
        </div>
        <div>
          Средний результат
          <strong>{average == null ? "—" : average + "%"}</strong>
          <small>от проверенного максимума</small>
        </div>
        <div>
          Ждут проверки<strong>{waiting}</strong>
          <small>аргументация до 25 баллов</small>
        </div>
        <div>
          Компетенции<strong>{bySkill.size}</strong>
          <small>с практическими заданиями</small>
        </div>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>
              Результаты собеседований{" "}
              <span className="count">{rows.length}</span>
            </h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Задание и участник</th>
                  <th className="hide-sm">Дата</th>
                  <th className="text-right">Балл</th>
                  <th>Проверка</th>
                  <th aria-label="Открыть" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="row" onClick={() => setOpen(r.id)}>
                    <td>
                      <button className="job">
                        {r.assignment.context.title}
                      </button>
                      <span className="block text-xs text-slate-500">
                        {r.assignment.mine ? "Вы" : r.assignment.student} ·{" "}
                        {r.assignment.context.skill}
                      </span>
                    </td>
                    <td className="hide-sm num whitespace-nowrap text-slate-500">
                      {when(r.created_at)}
                    </td>
                    <td className="num text-right whitespace-nowrap">
                      {r.report
                        ? r.report.assessed_max
                          ? `${r.report.score} / ${r.report.assessed_max}`
                          : "—"
                        : "…"}
                    </td>
                    <td>
                      {r.report && (
                        <span
                          className={
                            "tag " + (r.report.reviewed ? "ok" : "warn")
                          }
                        >
                          {r.report.reviewed ? "Проверено" : "Ждёт проверки"}
                        </span>
                      )}
                    </td>
                    <td className="w-8 text-slate-400">
                      <ChevronRight size={16} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <h2>По компетенциям</h2>
          </div>
          <ul>
            {[...bySkill].map(([skill, items]) => {
              const done = items.filter((r) => r.report?.assessed_max);
              const share = done.length
                ? done.reduce(
                    (n, r) => n + r.report!.score / r.report!.assessed_max,
                    0,
                  ) / done.length
                : null;
              return (
                <li
                  key={skill}
                  className="grid gap-1.5 border-t px-4 py-3 first:border-0"
                >
                  <div className="flex justify-between gap-3 text-[13px]">
                    <b className="font-medium">{skill}</b>
                    <span className="num text-slate-600">
                      {share == null ? "—" : Math.round(share * 100) + "%"} ·{" "}
                      {attempts(items.length)}
                    </span>
                  </div>
                  <span className="meter">
                    <i>
                      <b style={{ width: (share ?? 0) * 100 + "%" }} />
                    </i>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="border-t px-4 py-3 text-xs text-slate-500">
            Доля от проверенного максимума. Сводный отчёт по программе и
            выгрузка результатов пока не поддерживаются. Изменения программы
            выгружаются в DOCX из раздела «Учебные модули».
          </p>
        </section>
      </div>
    </>
  );
}

function Detail({
  row,
  writable,
  back,
}: {
  row: Row;
  writable: boolean;
  back: () => void;
}) {
  const session = useQuery({
    queryKey: ["session", row.id],
    queryFn: () => request<Attempt>("/interview-sessions/" + row.id),
  });
  const c = row.assignment.context;
  return (
    <>
      <div className="ctxbar">
        <Button variant="ghost" size="sm" onClick={back}>
          <ArrowLeft />
          Все результаты
        </Button>
        <div className="grid min-w-0 grow">
          <b className="truncate text-[14px]">{c.title}</b>
          <span className="truncate text-xs text-slate-500">
            {row.assignment.mine ? "Ваша попытка" : row.assignment.student} ·{" "}
            {c.skill} · {when(row.created_at)}
          </span>
        </div>
      </div>
      {session.error ? (
        <p role="alert">{session.error.message}</p>
      ) : session.data ? (
        <InterviewSession
          session={session.data}
          mine={false}
          review={writable && !row.assignment.mine}
          repeat={() => {}}
          starting={false}
        />
      ) : (
        <Loading />
      )}
    </>
  );
}
