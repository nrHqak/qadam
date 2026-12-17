import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  Lightbulb,
  MessagesSquare,
  Paperclip,
  RotateCcw,
  Send,
} from "lucide-react";
import { request } from "@/lib/api";
import {
  criteria,
  phases,
  zones,
  type Attempt,
  type Report,
} from "@/lib/interview";
import { Button } from "./ui/button";
import { Instruments, LabStand } from "./plc-lab";
import { Loading } from "./providers";

type Props = {
  session: Attempt;
  mine: boolean;
  review: boolean;
  repeat: () => void;
  starting: boolean;
};
function References({
  s,
  events = [],
  messages = [],
}: {
  s: Attempt;
  events?: string[];
  messages?: string[];
}) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium">
      {events.map((id) => (
        <a className="text-link" key={id} href={"#event-" + id}>
          Наблюдение № {s.events.find((e) => e.id === id)?.position}
        </a>
      ))}
      {messages.map((id) => (
        <a className="text-link" key={id} href={"#message-" + id}>
          Реплика № {s.messages.find((m) => m.id === id)?.position}
        </a>
      ))}
    </div>
  );
}

function Results({ session: s, mine, review, repeat, starting }: Props) {
  const path = "/interview-sessions/" + s.id + "/assessment";
  const cache = useQueryClient();
  const queryKey = ["assessment", s.id];
  const query = useQuery({
    queryKey,
    queryFn: () => request<Report>(path),
    staleTime: 0,
  });
  const mark = useMutation({
    mutationFn: (body: object) =>
      request<Report>(path + "/review", "POST", body),
    onSuccess: (r) => cache.setQueryData(queryKey, r),
  });
  const r = query.data;
  if (query.error) return <p role="alert">{query.error.message}</p>;
  if (!r) return <Loading />;
  const crit = Object.keys(criteria) as (keyof typeof criteria)[];
  return (
    <section className="panel overflow-hidden">
      <div className="report-head">
        <div className="grid gap-1">
          <span className={"tag w-fit " + (r.reviewed ? "ok" : "warn")}>
            {r.reviewed
              ? "Проверено преподавателем"
              : "Предварительный результат"}
          </span>
          <div className="report-score">
            {r.assessed_max
              ? r.score + " из " + r.assessed_max + " баллов"
              : "Ожидает проверки"}
          </div>
          {r.solution && r.assessed_max === 75 && (
            <p className="text-xs text-slate-500">
              Проверена практическая часть · максимум за попытку 100
            </p>
          )}
          <p className="text-[13px] text-slate-600">
            {r.independence} · Подсказки · {r.hint_ids.length}
          </p>
          <References s={s} messages={r.hint_ids} />
        </div>
        {mine && (
          <Button disabled={starting} onClick={repeat}>
            <RotateCcw />
            Повторить задание
          </Button>
        )}
      </div>
      {r.solution && (
        <p className="border-b px-5 py-2.5 text-[13px]">
          Участок отказа · <b>{r.solution}</b>
        </p>
      )}
      {!r.reviewed && (
        <p className="note warn mx-5 mt-4">
          {r.criteria.reasoning.mode === "llm"
            ? "Оценка AI за аргументацию предварительная. Требуется проверка преподавателя."
            : "Аргументация сохранена для преподавателя. До 25 баллов за неё пока не включены в итог."}
        </p>
      )}
      <div className="criteria">
        {crit.map((k) => {
          const item = r.criteria[k];
          return (
            <div key={k} className="criterion">
              <div className="flex items-baseline justify-between gap-2">
                <b>{criteria[k]}</b>
                <span className="num shrink-0 text-[13px]">
                  <b>{item.points ?? "—"}</b> / {item.maximum}
                </span>
              </div>
              <span className="meter">
                <i>
                  <b
                    style={{
                      width:
                        item.points == null
                          ? 0
                          : (100 * item.points) / item.maximum + "%",
                    }}
                  />
                </i>
              </span>
              {item.quote && (
                <blockquote className="quote">«{item.quote}»</blockquote>
              )}
              <p className="text-[13px] text-slate-600">{item.note}</p>
              <References
                s={s}
                events={item.event_ids}
                messages={item.message_ids}
              />
            </div>
          );
        })}
      </div>
      <div className="grid gap-3 border-t px-5 py-4 text-[13px]">
        {r.missing.length > 0 && (
          <p>Пропущенные измерения · {r.missing.join(", ")}</p>
        )}
        {r.errors.map((e) => (
          <p key={e} className="text-clay">
            {e}
          </p>
        ))}
        {r.recommendations.length > 0 && (
          <div>
            <b>Что потренировать</b>
            <ul className="mt-1 ml-5 list-disc text-slate-700">
              {r.recommendations.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {review && !r.reviewed && (
        <form
          className="grid gap-3 border-t bg-slate-50 px-5 py-4 sm:grid-cols-[160px_minmax(0,1fr)_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            mark.mutate({
              points: Number(data.get("points")),
              note: data.get("note"),
            });
          }}
        >
          <label>
            Аргументация, до 25
            <input
              name="points"
              required
              className="h-9 rounded-md border border-input bg-white px-3"
              type="number"
              min="0"
              max="25"
            />
          </label>
          <label>
            Обоснование оценки
            <textarea name="note" rows={1} maxLength={1500} required />
          </label>
          <Button disabled={mark.isPending}>Подтвердить оценку</Button>
          {mark.error && (
            <p role="alert" className="sm:col-span-3">
              {mark.error.message}
            </p>
          )}
        </form>
      )}
    </section>
  );
}

export function InterviewSession(props: Props) {
  const { session: s } = props;
  const [text, write] = useState("");
  const [zone, choose] = useState("");
  const [attached, attach] = useState<string[]>([]);
  const cache = useQueryClient();
  const chat = useRef<HTMLDivElement>(null);
  const { phase, events, messages, context: c } = s;
  const complete = phase === "completed",
    intro = phase === "introduction",
    transfer = phase === "transfer",
    diagnosis = phase === "diagnosis";
  const measuring = ["investigation", "follow_up", "diagnosis"].includes(phase);
  const selecting = c.template && (diagnosis || transfer);
  const last = messages.at(-1);
  useEffect(() => {
    if (chat.current && !complete)
      chat.current.scrollTop = chat.current.scrollHeight;
  }, [last?.id, complete]);
  const mutation = useMutation({
    mutationFn: ({ path, body }: { path: string; body: object }) =>
      request<Attempt>("/interview-sessions/" + s.id + "/" + path, "POST", {
        revision: s.revision,
        ...body,
      }),
    onSuccess: (updated, variables) => {
      cache.setQueryData(["session", s.id], updated);
      if (["messages", "complete"].includes(variables.path)) {
        write("");
        attach([]);
        choose("");
      }
      if (updated.phase === "completed") window.scrollTo(0, 0);
    },
    onError: () =>
      void cache.invalidateQueries({ queryKey: ["session", s.id] }),
  });
  const busy = mutation.isPending;
  function act(action: string, component: string) {
    mutation.mutate({
      path: "events",
      body: { action, component, request_id: crypto.randomUUID() },
    });
  }
  function submit(conclude = false) {
    const body = {
      text: intro
        ? "Готов начать"
        : text.trim() || (conclude ? "Перейду к итоговому выводу." : ""),
      zone: zone || null,
      event_ids: attached,
    };
    mutation.mutate(
      transfer
        ? { path: "complete", body }
        : {
            path: "messages",
            body: {
              ...body,
              intent: intro
                ? "begin"
                : diagnosis
                  ? "diagnose"
                  : conclude
                    ? "conclude"
                    : "answer",
            },
          },
    );
  }
  const order = Object.keys(phases).slice(0, -1);
  const at = order.indexOf(phase);
  const journal = c.template && (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <h2 className="flex items-center gap-2">
          <ClipboardList size={16} className="text-teal-500" />
          Журнал наблюдений · {events.length}
        </h2>
        {!complete && (
          <span className="text-xs text-slate-500">
            Отметьте измерения, на которые опирается ответ
          </span>
        )}
      </div>
      <div className="journal">
        {events.length === 0 && (
          <p className="px-4 py-3 text-[13px] text-slate-500">
            Действия на стенде появятся здесь.
          </p>
        )}
        {[...events].reverse().map((e) => (
          <label key={e.id} id={"event-" + e.id}>
            {!complete ? (
              <input
                type="checkbox"
                aria-label={"Прикрепить наблюдение " + e.position}
                checked={attached.includes(e.id)}
                disabled={
                  busy || (attached.length >= 20 && !attached.includes(e.id))
                }
                onChange={(ev) =>
                  attach(
                    ev.target.checked
                      ? [...attached, e.id]
                      : attached.filter((id) => id !== e.id),
                  )
                }
              />
            ) : (
              <span />
            )}
            <span className="no">№ {e.position}</span>
            <span>{e.result.text}</span>
            <small className="mono text-slate-500">v{e.state_version}</small>
          </label>
        ))}
      </div>
    </section>
  );
  const dialog = (
    <section className="panel dialog-area overflow-hidden">
      <div className="panel-head">
        <h2 className="flex items-center gap-2">
          <MessagesSquare size={16} className="text-teal-500" />
          {complete ? "Диалог" : phases[phase]}
        </h2>
        {!complete && (
          <span className="tag">
            {last?.mode === "llm" ? "Вопрос выбран AI" : "Локальный режим"}
          </span>
        )}
      </div>
      <div ref={chat} role="log" aria-label="Диалог" className="chat">
        {messages.map((m) => {
          const own = m.sender === "student";
          return (
            <div
              key={m.id}
              id={"message-" + m.id}
              className={
                "msg " + (own ? "own" : m.hint_level ? "them hint" : "them")
              }
            >
              <span className="who">
                {own
                  ? "Ответ"
                  : m.hint_level
                    ? "Подсказка " + m.hint_level
                    : m.mode === "llm"
                      ? "Интервьюер · AI"
                      : "Интервьюер · локально"}{" "}
                · {m.position}
              </span>
              {m.zone && <b>{zones[m.zone]}</b>}
              <p className="whitespace-pre-wrap">{m.text ?? m.message}</p>
              <References
                s={s}
                events={m.event_ids ?? m.referenced_event_ids}
              />
            </div>
          );
        })}
      </div>
      {!complete && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {selecting && (
            <label>
              {transfer ? "Зона на новом стенде" : "Зона неисправности"}
              <select
                className="min-w-0 max-w-full"
                value={zone}
                onChange={(e) => choose(e.target.value)}
                required
              >
                <option value="">Выберите участок</option>
                {Object.entries(zones).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!intro && (
            <label>
              {diagnosis
                ? "Обоснуйте диагноз"
                : transfer
                  ? "Объясните решение"
                  : "Ваш ответ"}
              <textarea
                required
                maxLength={3000}
                rows={3}
                disabled={busy}
                value={text}
                aria-label="Ответ студента"
                onChange={(e) => write(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={
                  diagnosis
                    ? "Свяжите вывод с наблюдениями…"
                    : "Напишите ответ…"
                }
              />
            </label>
          )}
          {attached.length > 0 && (
            <div className="flex items-center gap-2">
              <Paperclip size={14} className="text-slate-500" />
              <References s={s} events={attached} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="grow"
              disabled={
                busy || (!intro && !text.trim()) || !!(selecting && !zone)
              }
            >
              <Send />
              {intro
                ? "Начать разбор"
                : transfer
                  ? "Завершить собеседование"
                  : diagnosis
                    ? "Подтвердить диагноз"
                    : "Отправить"}
            </Button>
            {phase === "follow_up" && (
              <Button
                type="button"
                disabled={busy}
                variant="outline"
                onClick={() => submit(true)}
              >
                К диагнозу
              </Button>
            )}
          </div>
          {!intro && !transfer && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <Lightbulb size={14} />
              Подсказка
              {[1, 2, 3].map((level) => (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  aria-label={"Подсказка " + level}
                  key={level}
                  disabled={busy}
                  onClick={() =>
                    mutation.mutate({ path: "hints", body: { level } })
                  }
                >
                  {level}
                </Button>
              ))}
              <span className="ml-auto text-slate-500 max-sm:hidden">
                Ctrl + Enter — отправить
              </span>
            </div>
          )}
          {busy && (
            <p role="status" className="text-xs text-slate-500">
              Обработка…
            </p>
          )}
          {mutation.error && <p role="alert">{mutation.error.message}</p>}
        </form>
      )}
    </section>
  );
  return (
    <div className={"lab-session min-w-0" + (complete ? "" : " live")}>
      {!complete && (
        <div className="phases" aria-label={"Этап · " + phases[phase]}>
          {order.map((p, i) => (
            <span
              key={p}
              className={i < at ? "done" : i === at ? "now" : ""}
              aria-current={i === at ? "step" : undefined}
            >
              <b>{i + 1}</b>
              {phases[p as keyof typeof phases]}
            </span>
          ))}
        </div>
      )}
      <div className={complete ? "lab-grid done" : "lab-grid"}>
        <div className="stand-area grid min-w-0 gap-3">
          {complete && <Results {...props} />}
          {c.template && !complete && (
            <LabStand
              events={events}
              disabled={busy || !measuring}
              perform={act}
            />
          )}
          {!c.template && !complete && (
            <section className="panel grid gap-3 p-5">
              <h2>{c.title}</h2>
              <p>{c.task}</p>
              {c.objectives.map((o, i) => (
                <p key={i}>{o}</p>
              ))}
              <p className="text-slate-500">
                Текстовое собеседование без практического стенда. Аргументация
                оценивается отдельно.
              </p>
            </section>
          )}
        </div>
        <div className="tools-area grid min-w-0 gap-3">
          {c.template && !complete && (
            <Instruments
              events={events}
              disabled={busy || !measuring}
              perform={act}
            />
          )}
          {journal}
        </div>
        {dialog}
      </div>
    </div>
  );
}
