import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { request } from "@/lib/api";
import { pct, type Skill, type Run, type Match } from "@/lib/analysis";
import { Button } from "./ui/button";
import { Modal } from "./shell";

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
const states: Record<string, string> = {
  pending_review: "На проверке",
  confirmed: "Подтверждено",
  rejected: "Отклонено",
};
function Quotes({
  source,
}: {
  source: Match["market_evidence"] | Match["curriculum_evidence"];
}) {
  return source?.quotes.map((q, i) => (
    <blockquote
      className="mt-4 border-l-2 border-teal-500 pl-3 text-sm"
      key={i}
    >
      «{q.quote}»
      <div className="mt-1 text-xs text-slate-500" title={q.fragment_id}>
        {roles[q.role] ?? q.role} · {q.location}
      </div>
    </blockquote>
  ));
}
type Props = { pid: string; run: Run; writable: boolean; close: () => void };
export function EvidencePanel({
  matches,
  skill,
  ...props
}: Props & { skill: Skill; matches: Match[] }) {
  const [index, pick] = useState(0);
  return (
    <Modal wide title={skill.name} close={props.close}>
      {skill.gap != null &&
        skill.gap > 0 &&
        matches.some((m) => m.review_status === "confirmed") &&
        !props.run.is_stale && (
          <Link href={"/curriculum?result=" + skill.id} className="text-link">
            Открыть дефицит в учебных модулях →
          </Link>
        )}
      {matches.length > 1 && (
        <label>
          Сопоставление
          <select value={index} onChange={(e) => pick(Number(e.target.value))}>
            {matches.map((m, i) => (
              <option key={m.id} value={i}>
                {i + 1}. {m.market_evidence.employer} ·{" "}
                {m.curriculum_evidence?.module_name ?? "Нет совпадения"} ·{" "}
                {states[m.review_status]} · {pct(m.coverage_level)}
              </option>
            ))}
          </select>
        </label>
      )}
      {matches[index] && (
        <Decision key={matches[index].id} match={matches[index]} {...props} />
      )}
    </Modal>
  );
}
function Decision({
  pid,
  run,
  writable,
  close,
  match: m,
}: Props & { match: Match }) {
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
      close();
    },
  });
  const a = m.market_evidence,
    b = m.curriculum_evidence;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <section className="rounded-xl bg-slate-50 p-4">
        <h3 className="mb-3 font-semibold">Требования рынка</h3>
        <b className="text-sm">{a.title}</b>
        <p>{a.employer}</p>
        <Quotes source={a} />
        {a.source_url && (
          <a
            className="mt-4 inline-block text-primary"
            target="_blank"
            rel="noreferrer"
            href={a.source_url}
          >
            Первоисточник ↗
          </a>
        )}
      </section>
      <section className="rounded-xl bg-slate-50 p-4">
        <h3 className="mb-3 font-semibold">Учебные материалы</h3>
        {b ? (
          <>
            <b>{b.module_name}</b>
            <p>{b.skill}</p>
            <Quotes source={b} />
          </>
        ) : (
          <p>
            {run.program_title
              ? "Совпадений не найдено"
              : "Программа не выбрана"}
          </p>
        )}
      </section>
      <section className="grid content-start gap-3 rounded-xl border p-4">
        <h3 className="font-semibold">Заключение</h3>
        <span className="text-xs font-medium text-primary">
          {states[m.review_status]} · {pct(m.coverage_level)}
        </span>
        {m.similarity_score != null && (
          <span className="text-xs text-slate-500">
            Сходство названий · {pct(m.similarity_score)}
          </span>
        )}
        <p>{m.explanation}</p>
        {m.requires_confirmation && m.review_status === "pending_review" && (
          <span className="text-xs text-amber-800">
            Не учитывается до подтверждения
          </span>
        )}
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
            rows={2}
            value={comment}
            onChange={(e) => edit(e.target.value)}
            disabled={!writable}
            maxLength={1500}
          />
        </label>
        {review.error && <p role="alert">{review.error.message}</p>}
        {writable && (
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
        )}
      </section>
    </div>
  );
}
