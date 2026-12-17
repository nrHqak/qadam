import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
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
import { Lab } from "./plc-lab";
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
    <div className="flex flex-wrap gap-2 text-xs font-medium text-primary">
      {events.map((id) => (
        <a className="underline" key={id} href={"#event-" + id}>
          Наблюдение № {s.events.find((e) => e.id === id)?.position}
        </a>
      ))}
      {messages.map((id) => (
        <a className="underline" key={id} href={"#message-" + id}>
          Реплика № {s.messages.find((m) => m.id === id)?.position}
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
  return (
    <section className="panel grid gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2>
            {r.reviewed
              ? "Проверено преподавателем"
              : "Предварительный результат"}
          </h2>
          <div className="mt-1 text-2xl font-semibold text-primary">
            {r.assessed_max
              ? r.score + " из " + r.assessed_max + " баллов"
              : "Ожидает проверки"}
          </div>
          {r.solution && r.assessed_max === 75 && (
            <p className="text-sm text-slate-500">
              Проверена практическая часть · максимум за попытку 100
            </p>
          )}
          <p>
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
        <p className="font-semibold">Участок отказа · {r.solution}</p>
      )}
      {!r.reviewed && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
          {r.criteria.reasoning.mode === "llm"
            ? "Оценка AI за аргументацию предварительная. Требуется проверка преподавателя."
            : "Аргументация сохранена для преподавателя. До 25 баллов за неё пока не включены в итог."}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {(Object.keys(criteria) as (keyof typeof criteria)[]).map((k) => {
          const item = r.criteria[k];
          return (
            <div
              key={k}
              className="grid content-start gap-2 rounded-lg border p-4"
            >
              <div className="flex justify-between gap-2 font-semibold">
                {criteria[k]}
                <span className="shrink-0 text-primary">
                  {item.points ?? "—"} / {item.maximum}
                </span>
              </div>
              {item.quote && (
                <blockquote className="border-l-2 pl-3">
                  «{item.quote}»
                </blockquote>
              )}
              <p className="text-slate-600">{item.note}</p>
              <References
                s={s}
                events={item.event_ids}
                messages={item.message_ids}
              />
            </div>
          );
        })}
      </div>
      {r.missing.length > 0 && (
        <p>Пропущенные измерения · {r.missing.join(", ")}</p>
      )}
      {r.errors.map((e) => (
        <p key={e} className="text-rose-800">
          {e}
        </p>
      ))}
      <div>
        <b>Что потренировать</b>
        <ul className="ml-5 list-disc">
          {r.recommendations.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
      {review && !r.reviewed && (
        <form
          className="grid gap-3 border-t pt-4"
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
            Аргументация · до 25 баллов
            <input
              name="points"
              required
              className="rounded-md border p-2"
              type="number"
              min="0"
              max="25"
            />
          </label>
          <label>
            Обоснование оценки
            <textarea name="note" maxLength={1500} required />
          </label>
          <Button disabled={mark.isPending}>Подтвердить оценку</Button>
          {mark.error && <p role="alert">{mark.error.message}</p>}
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
  return (
    <div className="grid min-w-0 gap-4 [overflow-wrap:anywhere]">
      {complete ? (
        <Results {...props} />
      ) : (
        <div
          className="grid grid-cols-6 gap-1"
          aria-label={"Этап · " + phases[phase]}
        >
          {Object.keys(phases)
            .slice(0, -1)
            .map((p, i) => (
              <div
                key={p}
                className={
                  "h-1 rounded-full " +
                  (i <= Object.keys(phases).indexOf(phase)
                    ? "bg-primary"
                    : "bg-slate-200")
                }
              />
            ))}
        </div>
      )}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(315px,1fr)]">
        <div className="grid min-w-0 gap-4">
          {c.template && !complete && (
            <Lab
              events={events}
              disabled={busy || !measuring}
              perform={(action, component) =>
                mutation.mutate({
                  path: "events",
                  body: { action, component, request_id: crypto.randomUUID() },
                })
              }
            />
          )}
          {!c.template && (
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
          {c.template && (
            <section className="panel p-4">
              <h2>Журнал наблюдений · {events.length}</h2>
              {!complete && (
                <p className="my-2 text-xs text-slate-500">
                  Отметьте действия для следующего ответа. К диагнозу приложите
                  ключевые измерения.
                </p>
              )}
              <div className="max-h-64 overflow-auto">
                {[...events].reverse().map((e) => (
                  <label
                    key={e.id}
                    id={"event-" + e.id}
                    className="flex scroll-mt-24 items-center gap-2 border-t p-2 target:bg-amber-100"
                  >
                    {!complete && (
                      <input
                        type="checkbox"
                        className="accent-primary"
                        aria-label={"Прикрепить наблюдение " + e.position}
                        checked={attached.includes(e.id)}
                        disabled={
                          busy ||
                          (attached.length >= 20 && !attached.includes(e.id))
                        }
                        onChange={(ev) =>
                          attach(
                            ev.target.checked
                              ? [...attached, e.id]
                              : attached.filter((id) => id !== e.id),
                          )
                        }
                      />
                    )}
                    <span className="shrink-0 font-mono text-xs text-slate-500">
                      № {e.position}
                    </span>
                    <span>{e.result.text}</span>
                    <small className="ml-auto shrink-0 text-slate-500">
                      v{e.state_version}
                    </small>
                  </label>
                ))}
              </div>
            </section>
          )}
        </div>
        <section className="panel order-first grid min-w-0 gap-3 p-4 lg:order-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2">
              <MessagesSquare size={18} className="text-primary" />
              {phases[phase]}
            </h2>
            {!complete && (
              <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">
                {last?.mode === "llm" ? "Вопрос выбран AI" : "Локальный режим"}
              </span>
            )}
          </div>
          <div
            ref={chat}
            role="log"
            aria-label="Диалог"
            className="grid max-h-[22rem] min-h-32 content-start gap-3 overflow-y-auto pr-1"
          >
            {messages.map((m) => {
              const own = m.sender === "student";
              return (
                <div
                  key={m.id}
                  id={"message-" + m.id}
                  className={
                    "grid max-w-[95%] scroll-mt-20 gap-1 rounded-xl p-3 target:bg-amber-100 " +
                    (own
                      ? "justify-self-end rounded-br-sm bg-teal-50"
                      : "justify-self-start rounded-bl-sm bg-slate-100")
                  }
                >
                  <span className="text-xs font-medium text-slate-500">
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
              className="grid gap-3 border-t pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              {!intro && !transfer && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <Lightbulb size={16} />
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
                </div>
              )}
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
                  <Paperclip size={14} />
                  <References s={s} events={attached} />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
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
              {busy && (
                <p role="status" className="text-slate-500">
                  Обработка…
                </p>
              )}
              {mutation.error && <p role="alert">{mutation.error.message}</p>}
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
