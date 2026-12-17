import { useState, useEffect } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { ArrowLeft, Download } from "lucide-react";
import { request, type Unit } from "@/lib/api";
import { metric, pct } from "@/lib/analysis";
import {
  path,
  when,
  states,
  keys,
  categories,
  type Summary,
  type Detail,
  type Version,
  type Snapshot,
  type Saved,
  type Plan,
  type Forecast,
} from "@/lib/curriculum";
import { Modal } from "./shell";
import { Loading } from "./providers";
import { Button } from "./ui/button";
import { Diff, Editor, Hours } from "./curriculum-fields";

type Props = {
  pid: string;
  writable: boolean;
  summary: Summary;
  versions: Version[];
  back: () => void;
  rebase: () => void;
};
export function Proposal(props: Props) {
  const { pid, summary: s } = props;
  const url = path(pid) + "/proposals/" + s.id;
  const item = useQuery({
    queryKey: ["proposal", pid, s.id, s.revision],
    queryFn: () => request<Detail>(url),
  });
  const base = useQuery({
    queryKey: ["snapshot", pid, s.version_id],
    queryFn: () => request<Snapshot>(path(pid) + "/versions/" + s.version_id),
  });
  if (item.error || base.error)
    return <p role="alert">{(item.error ?? base.error)?.message}</p>;
  if (!item.data || !base.data) return <Loading />;
  const unit = base.data.snapshot.modules.find(
    (m) => m.id === item.data.basis.module_id,
  );
  if (!unit) return <p role="alert">Нет исходного модуля</p>;
  return (
    <EditorView
      {...props}
      key={item.data.revision}
      url={url}
      item={item.data}
      module={unit}
    />
  );
}

function HoursCompare({ sim }: { sim: Forecast }) {
  const total = (h: Record<string, number>) =>
    keys.reduce((n, k) => n + (h[k] ?? 0), 0);
  const max = Math.max(total(sim.hours.before), total(sim.hours.after), 1);
  return (
    <div className="grid gap-1.5">
      {(["before", "after"] as const).map((when) => (
        <div
          key={when}
          className="grid grid-cols-[52px_minmax(0,1fr)_52px] items-center gap-2 text-xs"
        >
          <span className="text-slate-500">
            {when === "before" ? "Было" : "Стало"}
          </span>
          <div className="hourbar" aria-hidden>
            {keys.map((k) => (
              <span
                key={k}
                className={k}
                style={{ width: (100 * sim.hours[when][k]) / max + "%" }}
              />
            ))}
          </div>
          <span className="num text-right">{total(sim.hours[when])} ч</span>
        </div>
      ))}
      <div className="legend">
        {keys.map((k) => (
          <span key={k}>
            <i className={"hourbar-key " + k} />
            {categories[k]}{" "}
            <b className="num">
              {sim.hours.before[k]} → {sim.hours.after[k]} ч
            </b>
          </span>
        ))}
      </div>
    </div>
  );
}

function Metrics({ sim, before }: { sim: Forecast; before: number }) {
  return (
    <section className="panel overflow-hidden">
      <div className="metrics rounded-none border-0 border-b">
        {[
          ["Текущий индекс", metric(sim.baseline), ""],
          ["Прогноз индекса", metric(sim.projected), "lead"],
          ["Покрытие навыка", pct(before) + " → " + pct(sim.level), ""],
          ["Закрытые дефициты", sim.closed, ""],
        ].map(([label, value, cls]) => (
          <div key={label} className={String(cls) || undefined}>
            {label}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="grid gap-3 px-4 py-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
        <HoursCompare sim={sim} />
        <div className="grid gap-1.5 text-xs text-slate-500">
          <p>
            Прогноз документального покрытия на той же выборке вакансий.
            Фактические навыки студентов не проверялись.
          </p>
          <details className="text-[13px] text-slate-700">
            <summary className="text-link cursor-pointer">
              Покрытие по всем компетенциям
            </summary>
            {sim.skills.map((r, i) => (
              <div className="mt-1.5 flex justify-between gap-3" key={i}>
                {r.name}
                <b className="num shrink-0">
                  {pct(r.coverage)} → {pct(r.projected)}
                </b>
              </div>
            ))}
          </details>
        </div>
      </div>
    </section>
  );
}

function EditorView({
  pid,
  writable,
  summary,
  versions,
  back,
  rebase,
  url,
  item,
  module,
}: Props & { url: string; item: Detail; module: Unit }) {
  const query = useQueryClient();
  const [tab, show] = useState("diff");
  const [p, set] = useState<Plan>(item.proposal);
  const [debounced, settle] = useState(p);
  const [comment, write] = useState("");
  const [confirm, ask] = useState("");
  const { basis: b, status, revision } = item;
  const dirty = JSON.stringify(p) !== JSON.stringify(item.proposal);
  const active =
    writable &&
    !summary.conflict &&
    !["approved", "rejected", "superseded"].includes(status);
  const editable = active && ["draft", "changes_requested"].includes(status);
  const version = versions.find((v) => v.id === item.version_id);
  const final = versions.find((v) => v.id === item.approved_version_id);
  useEffect(() => {
    const id = setTimeout(() => settle(p), 340);
    return () => clearTimeout(id);
  }, [p]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  const preview = useQuery({
    queryKey: ["simulate", pid, item.id, revision, debounced],
    queryFn: () =>
      request<Saved>(url + "/simulate", "POST", {
        revision,
        proposal: debounced,
      }),
    enabled: editable && dirty && p === debounced,
    retry: false,
    gcTime: 20000,
  });
  const sim = dirty && preview.data ? preview.data.simulation : item.simulation;
  const save = useMutation({
    mutationFn: async (action: string) => {
      if (action === "optimize")
        return request<Saved>(url + "/simulate", "POST", {
          revision,
          proposal: p,
          optimize: true,
        });
      if (action === "save")
        return request<Saved>(url, "PUT", { revision, proposal: p });
      return request<Detail>(url + "/review", "POST", {
        revision,
        action,
        comment,
      });
    },
    onSuccess: async (result, action) => {
      if (action === "optimize") {
        set(result.proposal);
        settle(result.proposal);
        return;
      }
      ask("");
      await query.invalidateQueries();
    },
    onError: () => ask(""),
  });
  const download = useMutation({
    mutationFn: async () => {
      const blob = await request<Blob>(url + "/export", "GET", undefined, true);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download =
        "Qadam-" +
        (final ? "v" + final.number : "draft") +
        "-" +
        item.id +
        ".docx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    },
  });
  function patch(part: Partial<Plan>) {
    set({ ...p, ...part });
    save.reset();
  }
  const controls = { p, patch };
  const pending = save.isPending;
  const tabs: { [key: string]: string } = {
    diff: "Сравнение",
    content: editable ? "Редактировать" : "Содержание",
    hours: "Часы",
    practice: "Практическая работа",
    history: "Согласование",
  };
  const flow = ["draft", "pending_review", "approved"];
  const at = flow.indexOf(status === "changes_requested" ? "draft" : status);
  return (
    <>
      <div className="toolbar">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => (dirty ? ask("leave") : back())}
        >
          <ArrowLeft />
          Все предложения
        </Button>
        <div className="grow" />
        <Button
          size="sm"
          variant="outline"
          disabled={dirty || pending || download.isPending}
          title={dirty ? "Сохраните черновик перед экспортом" : undefined}
          onClick={() => download.mutate()}
        >
          <Download />
          Экспорт DOCX
        </Button>
      </div>
      <section className="panel">
        <div className="detail-head static">
          <div className="grid min-w-0 gap-1">
            <h2 className="text-lg wrap-anywhere">{b.name}</h2>
            <p className="text-[13px] text-slate-600">
              {b.program_title} › {module.title} · версия {version?.number} →{" "}
              {final ? "версия " + final.number : "предложение"}
            </p>
            <p className="text-xs text-slate-500">
              {b.mode === "llm"
                ? "LLM · " + b.model
                : b.mode === "mock"
                  ? "Тестовый провайдер"
                  : "Шаблонная рекомендация"}{" "}
              · Спрос {b.count}/{b.sample} · {b.demo ? "Демо" : "Рынок"}
            </p>
          </div>
          <div className="grid justify-items-end gap-2">
            <span className={"tag " + status}>
              {states[status]} · {revision}
            </span>
            {at >= 0 && !summary.conflict && (
              <div className="status-steps" aria-hidden>
                {["Черновик", "На согласовании", "Утверждено"].map((t, i) => (
                  <span
                    key={t}
                    className={i < at ? "done" : i === at ? "now" : ""}
                  >
                    {t}
                    {i < 2 && <i />}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
      {summary.conflict && (
        <div className="note bad items-center" role="alert">
          <span className="grow">
            Исходная программа или анализ изменились. Повторите анализ и
            подтвердите дефицит. При обновлении будет создан новый черновик,
            прежний сохранится в истории.
          </span>
          {writable && (
            <Button size="sm" onClick={rebase}>
              Обновить черновик
            </Button>
          )}
        </div>
      )}
      <Metrics sim={sim} before={b.coverage} />
      {dirty && (preview.isFetching || debounced !== p) && (
        <p role="status" className="text-xs text-slate-500">
          Пересчитываем прогноз…
        </p>
      )}
      {dirty && preview.error && (
        <p role="alert" className="note bad">
          {preview.error.message}. Проверьте обязательные поля и сумму баллов.
          Показан сохранённый прогноз.
        </p>
      )}
      {!!sim.errors.length && (
        <details className="note warn block" open>
          <summary className="cursor-pointer font-medium">
            Для согласования осталось исправить · {sim.errors.length}
          </summary>
          <ul className="mt-2 list-disc pl-5">
            {sim.errors.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
      <section className="panel min-w-0 overflow-hidden">
        <div className="tabs px-2" role="tablist">
          {Object.entries(tabs).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={k === tab}
              onClick={() => show(k)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          {tab === "diff" && <Diff p={p} sim={sim} module={module} basis={b} />}
          {(tab === "content" || tab === "hours") && (
            <fieldset disabled={!editable || pending} className="min-w-0">
              {tab === "content" ? (
                <Editor {...controls} module={module} basis={b} />
              ) : (
                <Hours {...controls} optimize={() => save.mutate("optimize")} />
              )}
            </fieldset>
          )}
          {tab === "practice" &&
            (sim.fields.practical_tasks ? (
              <section className="grid max-w-3xl gap-4 text-[13.5px]">
                <h2>{p.content.topic}</h2>
                {[
                  ["Результат обучения", sim.fields.description],
                  ["План занятия", p.content.practice_plan],
                  ["Ресурсы", p.content.equipment.join(", ")],
                  ["Задание", sim.fields.practical_tasks],
                  ["Критерии проверки", sim.fields.assessment_criteria],
                ].map(([label, value]) => (
                  <div key={label}>
                    <div className="field-label">{label}</div>
                    <p className="whitespace-pre-line">{value}</p>
                  </div>
                ))}
                <div>
                  <div className="field-label">Ожидаемые действия</div>
                  <ol className="list-decimal pl-5">
                    {p.content.actions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ol>
                </div>
                <div className="overflow-hidden rounded-md border">
                  {p.content.rubric.map((r, i) => (
                    <div
                      key={i}
                      className="flex justify-between gap-2 border-t px-3 py-2 first:border-0"
                    >
                      {r.label}
                      <b className="num">{r.points}/100</b>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-500">
                  Шаблон симуляции не назначен. Задание доступно для проверки
                  методистом.
                </p>
              </section>
            ) : (
              <p className="text-slate-500">
                Изменение не добавляет практическую работу.
              </p>
            ))}
          {tab === "history" && (
            <ol className="grid max-w-2xl gap-3">
              {item.history.map((e, i) => (
                <li className="quote" key={i}>
                  <b>{states[e.action]}</b>
                  <div className="text-xs text-slate-500" title={e.user}>
                    {when(e.at)} ·{" "}
                    {e.user === item.author_id ? "Автор" : "Эксперт"}{" "}
                    {e.user.slice(0, 8)}
                  </div>
                  {e.comment && <p className="mt-1">{e.comment}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
      {active && (
        <section className="actionbar">
          {!dirty && (
            <label className="min-w-60 grow">
              <span className="sr-only">Комментарий эксперта</span>
              <textarea
                rows={1}
                maxLength={2000}
                aria-label="Комментарий эксперта"
                placeholder="Комментарий эксперта…"
                value={comment}
                onChange={(e) => write(e.target.value)}
              />
            </label>
          )}
          {dirty ? (
            <>
              <span className="grow text-[13px] text-slate-600">
                Есть несохранённые правки
              </span>
              <Button variant="ghost" onClick={() => set(item.proposal)}>
                Отменить правки
              </Button>
              <Button disabled={pending} onClick={() => save.mutate("save")}>
                Сохранить черновик
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                disabled={!comment.trim() || pending}
                onClick={() => save.mutate("comment")}
              >
                Добавить комментарий
              </Button>
              {status === "pending_review" && (
                <>
                  <Button
                    variant="ghost"
                    className="text-destructive"
                    disabled={pending}
                    onClick={() => ask("reject")}
                  >
                    Отклонить
                  </Button>
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() => save.mutate("request_changes")}
                  >
                    Вернуть на доработку
                  </Button>
                  <Button disabled={pending} onClick={() => ask("approve")}>
                    Утвердить
                  </Button>
                </>
              )}
              {editable && (
                <Button
                  disabled={pending || !!sim.errors.length}
                  title={
                    sim.errors.length
                      ? "Сначала исправьте замечания проверки"
                      : undefined
                  }
                  onClick={() => save.mutate("submit")}
                >
                  На согласование
                </Button>
              )}
            </>
          )}
        </section>
      )}
      {(save.error || download.error) && (
        <p role="alert">{(save.error ?? download.error)?.message}</p>
      )}
      {confirm && (
        <Modal
          title={
            confirm === "approve"
              ? "Утвердить новую версию?"
              : confirm === "reject"
                ? "Отклонить предложение?"
                : "Выйти без сохранения?"
          }
          close={() => ask("")}
        >
          <p>
            {confirm === "approve"
              ? "Изменения будут записаны в действующую программу. Утверждённая версия сохранится в истории."
              : confirm === "reject"
                ? "Предложение будет закрыто. Программа сохранится без изменений."
                : "Несохранённые правки будут потеряны."}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => ask("")}>
              Отмена
            </Button>
            <Button
              variant={confirm === "approve" ? "default" : "destructive"}
              disabled={pending}
              onClick={() =>
                confirm === "leave" ? back() : save.mutate(confirm)
              }
            >
              {confirm === "approve"
                ? "Утвердить версию"
                : confirm === "reject"
                  ? "Подтвердить отклонение"
                  : "Выйти"}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
