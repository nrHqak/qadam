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

function Metrics({ sim, before }: { sim: Forecast; before: number }) {
  return (
    <section className="panel grid gap-4 p-5">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          ["Текущий индекс", metric(sim.baseline)],
          ["Прогноз индекса", metric(sim.projected)],
          ["Покрытие навыка", pct(before) + " → " + pct(sim.level)],
          ["Закрытые дефициты", sim.closed],
        ].map(([label, value], i) => (
          <div className="text-xs text-slate-500" key={label}>
            {label}
            <b
              className={
                "mt-1 block text-xl " +
                (i === 1 ? "text-primary" : "text-slate-800")
              }
            >
              {value}
            </b>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 border-t pt-3 text-sm">
        {keys.map((k) => (
          <span key={k}>
            {categories[k]}{" "}
            <b>
              {sim.hours.before[k]} → {sim.hours.after[k]} ч
            </b>
          </span>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        Прогноз документального покрытия на той же выборке вакансий. Фактические
        навыки студентов не проверялись.
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-primary">
          Покрытие по всем компетенциям
        </summary>
        {sim.skills.map((r, i) => (
          <div className="mt-2 flex justify-between gap-3" key={i}>
            {r.name}
            <b>
              {pct(r.coverage)} → {pct(r.projected)}
            </b>
          </div>
        ))}
      </details>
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
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={() => (dirty ? ask("leave") : back())}>
          <ArrowLeft />
          Все предложения
        </Button>
        <Button
          variant="outline"
          disabled={dirty || pending || download.isPending}
          onClick={() => download.mutate()}
        >
          <Download />
          Экспорт DOCX
        </Button>
      </div>
      <section className="panel grid gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>{b.name}</h2>
          <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
            {states[status]} · {revision}
          </span>
        </div>
        <div>
          {b.program_title} · {module.title}
        </div>
        <p className="text-sm text-slate-500">
          Версия {version?.number} →{" "}
          {final ? "версия " + final.number : "предложение"} ·{" "}
          {b.mode === "llm"
            ? "LLM · " + b.model
            : b.mode === "mock"
              ? "Тестовый провайдер"
              : "Шаблонная рекомендация"}{" "}
          · Спрос {b.count}/{b.sample} · {b.demo ? "Демо" : "Рынок"}
        </p>
      </section>
      {summary.conflict && (
        <section className="panel p-5">
          <p role="alert">
            Исходная программа или анализ изменились. Повторите анализ и
            подтвердите дефицит. При обновлении будет создан новый черновик,
            прежний сохранится в истории.
          </p>
          {writable && (
            <Button className="mt-3" onClick={rebase}>
              Обновить черновик
            </Button>
          )}
        </section>
      )}
      <Metrics sim={sim} before={b.coverage} />
      {dirty && (preview.isFetching || debounced !== p) && (
        <p role="status">Пересчитываем прогноз…</p>
      )}
      {dirty && preview.error && (
        <p role="alert">
          {preview.error.message}. Проверьте обязательные поля и сумму баллов.
          Показан сохранённый прогноз.
        </p>
      )}
      {!!sim.errors.length && (
        <details
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
          open
        >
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
      <section className="panel grid min-w-0 gap-5 p-4 sm:p-5">
        <div className="flex min-w-0 flex-wrap gap-1 border-b pb-3">
          {Object.entries(tabs).map(([k, label]) => (
            <Button
              size="sm"
              key={k}
              variant={k === tab ? "default" : "ghost"}
              onClick={() => show(k)}
            >
              {label}
            </Button>
          ))}
        </div>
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
            <section className="grid gap-4">
              <h2>{p.content.topic}</h2>
              {[
                ["Результат обучения", sim.fields.description],
                ["План занятия", p.content.practice_plan],
                ["Ресурсы", p.content.equipment.join(", ")],
                ["Задание", sim.fields.practical_tasks],
                ["Критерии проверки", sim.fields.assessment_criteria],
              ].map(([label, value]) => (
                <div key={label}>
                  <b>{label}</b>
                  <p className="mt-1 whitespace-pre-line">{value}</p>
                </div>
              ))}
              <b>Ожидаемые действия</b>
              <ol className="list-decimal pl-5">
                {p.content.actions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ol>
              {p.content.rubric.map((r, i) => (
                <div
                  key={i}
                  className="flex justify-between gap-2 border-t pt-2"
                >
                  {r.label}
                  <b>{r.points}/100</b>
                </div>
              ))}
              <p className="text-sm text-slate-500">
                Шаблон симуляции не назначен. Задание доступно для проверки
                методистом.
              </p>
            </section>
          ) : (
            <p>Изменение не добавляет практическую работу.</p>
          ))}
        {tab === "history" && (
          <section className="grid gap-3">
            <h2>История согласования</h2>
            {item.history.map((e, i) => (
              <div className="border-l-2 border-teal-500 pl-3" key={i}>
                <b>{states[e.action]}</b>
                <div className="text-xs text-slate-500" title={e.user}>
                  {when(e.at)} ·{" "}
                  {e.user === item.author_id ? "Автор" : "Эксперт"}{" "}
                  {e.user.slice(0, 8)}
                </div>
                {e.comment && <p className="mt-1">{e.comment}</p>}
              </div>
            ))}
          </section>
        )}
      </section>
      {active && (
        <section className="panel grid gap-3 p-5">
          {!dirty && (
            <label>
              Комментарий эксперта
              <textarea
                rows={2}
                maxLength={2000}
                value={comment}
                onChange={(e) => write(e.target.value)}
              />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            {dirty ? (
              <>
                <Button disabled={pending} onClick={() => save.mutate("save")}>
                  Сохранить черновик
                </Button>
                <Button variant="outline" onClick={() => set(item.proposal)}>
                  Отменить правки
                </Button>
              </>
            ) : (
              <>
                {editable && (
                  <Button
                    disabled={pending || !!sim.errors.length}
                    onClick={() => save.mutate("submit")}
                  >
                    На согласование
                  </Button>
                )}
                {status === "pending_review" && (
                  <>
                    <Button disabled={pending} onClick={() => ask("approve")}>
                      Утвердить
                    </Button>
                    <Button
                      variant="outline"
                      disabled={pending}
                      onClick={() => save.mutate("request_changes")}
                    >
                      Вернуть на доработку
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={pending}
                      onClick={() => ask("reject")}
                    >
                      Отклонить
                    </Button>
                  </>
                )}
                <Button
                  variant="outline"
                  disabled={!comment.trim() || pending}
                  onClick={() => save.mutate("comment")}
                >
                  Добавить комментарий
                </Button>
              </>
            )}
          </div>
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
