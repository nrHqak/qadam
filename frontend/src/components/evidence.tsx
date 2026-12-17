import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Layers3, X } from "lucide-react";
import { request } from "@/lib/api";
import { pct, score, type Skill, type Run, type Match } from "@/lib/analysis";
import { Button } from "./ui/button";

const roles: Record<string, string> = {
  theory: "Теоретическая тема",
  raw_text: "Исходный текст",
  responsibilities: "Обязанности",
  requirements: "Требования",
  module_title: "Название модуля",
  description: "Описание",
  practical_tasks: "Практика",
  assessment_criteria: "Критерий",
};
export const reviewStates: Record<string, string> = {
  pending_review: "На проверке",
  confirmed: "Подтверждено",
  rejected: "Отклонено",
};
const levels: Record<string, string> = {
  "0": "Отсутствует",
  "0.25": "Упоминание",
  "0.5": "Метод",
  "0.75": "Практика",
  "1": "Оценивание",
};
function Quotes({
  source,
  program = false,
}: {
  source: Match["market_evidence"] | Match["curriculum_evidence"];
  program?: boolean;
}) {
  return source?.quotes.map((q, i) => (
    <blockquote className={"quote" + (program ? " program" : "")} key={i}>
      «{q.quote}»
      <small title={q.fragment_id}>
        {roles[q.role] ?? q.role} · {q.location}
        {!q.original && " · не сверено с оригиналом"}
      </small>
    </blockquote>
  ));
}
type Props = { pid: string; run: Run; writable: boolean; close?: () => void };

export function EvidencePanel({
  matches,
  skill,
  ...props
}: Props & { skill: Skill; matches: Match[] }) {
  const [index, pick] = useState(0);
  const m = matches[index];
  const eligible =
    skill.gap != null &&
    skill.gap > 0 &&
    matches.some((x) => x.review_status === "confirmed") &&
    !props.run.is_stale;
  return (
    <>
      <div className="detail-head">
        <div className="min-w-0">
          <h2 className="text-base wrap-anywhere">{skill.name}</h2>
          <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600">
            <span>
              Спрос <b className="num">{pct(skill.demand)}</b>
            </span>
            <span>
              Покрытие <b className="num">{pct(skill.coverage)}</b>
            </span>
            <span>
              Приоритет <b className="num">{score(skill.gap)}</b>
            </span>
          </p>
        </div>
        {props.close && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Закрыть доказательства"
            onClick={props.close}
            className="-mr-1"
          >
            <X />
          </Button>
        )}
      </div>
      <div className="detail-body">
        {eligible && (
          <Link
            href={"/curriculum?result=" + skill.id}
            className="note good items-center font-medium hover:underline"
          >
            <Layers3 />
            Подтверждённый дефицит. Подготовить изменение программы
            <ArrowUpRight className="ml-auto" />
          </Link>
        )}
        {matches.length > 1 && (
          <div className="grid gap-1">
            <div className="field-label">Сопоставления · {matches.length}</div>
            <div className="matchlist" role="tablist">
              {matches.map((x, i) => (
                <button
                  key={x.id}
                  role="tab"
                  aria-selected={i === index}
                  onClick={() => pick(i)}
                >
                  <span className="truncate">{x.market_evidence.employer}</span>
                  <span className="truncate text-slate-500">
                    {x.curriculum_evidence?.module_name ?? "Нет совпадения"}
                  </span>
                  <span className={"tag " + x.review_status}>
                    {reviewStates[x.review_status]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {m ? (
          <Decision key={m.id} match={m} {...props} />
        ) : (
          <p className="text-[13px] text-slate-500">
            Для этой компетенции нет сопоставлений.
          </p>
        )}
      </div>
    </>
  );
}

function Decision({ pid, run, writable, match: m }: Props & { match: Match }) {
  const [level, setLevel] = useState(String(m.coverage_level ?? ""));
  const [comment, edit] = useState(m.comment ?? "");
  const query = useQueryClient();
  const review = useMutation({
    mutationFn: (status: string) =>
      request<Match>("/matches/" + m.id + "/review", "POST", {
        status,
        comment,
        coverage_level: level === "" ? null : Number(level),
      }),
    onSuccess: async () => {
      await Promise.all([
        query.invalidateQueries({ queryKey: ["analyses", pid] }),
        query.invalidateQueries({ queryKey: ["results", pid, run.id] }),
      ]);
    },
  });
  const a = m.market_evidence,
    b = m.curriculum_evidence;
  return (
    <div className="trace">
      <section>
        <div className="trace-label">Требование рынка</div>
        <b className="block text-[13px]">{a.title}</b>
        <p className="text-xs text-slate-500">{a.employer}</p>
        <div className="mt-2 grid gap-2">
          <Quotes source={a} />
        </div>
        {a.source_url && (
          <a
            className="text-link mt-2"
            target="_blank"
            rel="noreferrer"
            href={a.source_url}
          >
            Первоисточник ↗
          </a>
        )}
      </section>
      <div className="trace-link">
        <span
          className={
            "swatch-sm " +
            (m.coverage_level == null
              ? "lv-none"
              : "lv-" + Math.round(m.coverage_level * 100))
          }
        >
          {pct(m.coverage_level)}
        </span>
        <span>
          {m.coverage_level == null
            ? "Покрытие неизвестно"
            : levels[String(m.coverage_level)]}
          {m.similarity_score != null &&
            ` · сходство названий ${pct(m.similarity_score)}`}
        </span>
        <span className={"tag " + m.review_status}>
          {reviewStates[m.review_status]}
        </span>
      </div>
      <section>
        <div className="trace-label">Учебные материалы</div>
        {b ? (
          <>
            <b className="block text-[13px]">{b.module_name}</b>
            <p className="text-xs text-slate-500">{b.skill}</p>
            <div className="mt-2 grid gap-2">
              <Quotes source={b} program />
            </div>
          </>
        ) : (
          <p className="text-[13px] text-slate-500">
            {run.program_title
              ? "Совпадений в программе не найдено."
              : "Программа не выбрана в параметрах анализа."}
          </p>
        )}
      </section>
      <section className="grid gap-3 border-t pt-3">
        <p className="text-[13px] text-slate-700">{m.explanation}</p>
        {m.requires_confirmation && m.review_status === "pending_review" && (
          <p className="note warn">
            Не учитывается в расчёте до подтверждения.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <label>
            Уровень покрытия
            <select
              value={level}
              disabled={!writable || (!b && !run.parameters.complete)}
              onChange={(e) => setLevel(e.target.value)}
            >
              <option value="">Неизвестно</option>
              {run.parameters.complete && (
                <option value="0">0% · Отсутствует</option>
              )}
              {b && (
                <>
                  <option value="0.25">25% · Упоминание</option>
                  <option value="0.5">50% · Метод</option>
                  <option value="0.75">75% · Практика</option>
                  <option value="1">100% · Оценивание</option>
                </>
              )}
            </select>
          </label>
          <label>
            Комментарий
            <textarea
              rows={1}
              value={comment}
              onChange={(e) => edit(e.target.value)}
              disabled={!writable}
              maxLength={1500}
              placeholder="Почему вы так решили…"
            />
          </label>
        </div>
        {review.error && <p role="alert">{review.error.message}</p>}
        {review.isSuccess && (
          <p role="status" className="text-xs text-teal-700">
            Решение сохранено, показатели пересчитаны.
          </p>
        )}
        {writable ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={review.isPending}
              onClick={() => review.mutate("confirmed")}
            >
              Подтвердить
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={review.isPending}
              onClick={() => review.mutate("rejected")}
            >
              Отклонить
            </Button>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            {run.is_stale
              ? "Анализ устарел. Решения принимаются в новом запуске."
              : "Решение принимает редактор проекта."}
          </p>
        )}
      </section>
    </div>
  );
}
