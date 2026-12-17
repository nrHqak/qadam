import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import {
  type Batch,
  type Program,
  type Fragment,
  type Hours,
  type Structure,
  type Unit,
  pipeline,
} from "@/lib/api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Loading } from "./providers";

type Props = {
  pid: string;
  program?: Program;
  batch?: Batch;
  close: () => void;
  writable: boolean;
};
export function ProgramEditor(props: Props) {
  const { pid, program, batch } = props;
  const api = pipeline(pid);
  const doc = program?.source_document_id || batch?.document_id;
  const source = useQuery({
    queryKey: ["document", pid, doc],
    queryFn: () => api.document(doc!),
    enabled: !!doc,
  });
  const saved = useQuery({
    queryKey: ["structure", pid, program?.id],
    queryFn: () => api.structure(program!.id),
    enabled: !!program,
  });
  const content = batch?.payload.program || saved.data;
  if (source.error || saved.error)
    return <p role="alert">{(source.error || saved.error)?.message}</p>;
  if (!content || source.isLoading) return <Loading />;
  return (
    <Form
      {...props}
      initial={content}
      fragments={source.data?.fragments ?? []}
    />
  );
}
const titles: Record<keyof Hours, string> = {
  total_hours: "Всего",
  theory_hours: "Теория",
  practice_hours: "Практика",
  assessment_hours: "Аттестация",
};
function location(f: Fragment) {
  return (
    (f.page ? "Стр. " + f.page + " · " : "") +
    (f.cells ? "Таблица" : f.kind === "heading" ? "Заголовок" : "Абзац") +
    " " +
    f.position
  );
}
function Form({
  pid,
  program,
  batch,
  close,
  writable,
  initial,
  fragments,
}: Props & { initial: Structure; fragments: Fragment[] }) {
  const query = useQueryClient();
  const [data, set] = useState(initial);
  const [active, focus] = useState<string | null>();
  const save = useMutation({
    mutationFn: async () => {
      if (batch) await pipeline(pid).confirm(batch.id, { program: data });
      else if (program) await pipeline(pid).save(program.id, data);
    },
    onSuccess: async () => {
      await query.invalidateQueries();
      close();
    },
  });
  function evidence(
    value: string | null | undefined,
    update: (id: string | null) => void,
  ) {
    if (!fragments.length) return null;
    return (
      <label>
        Фрагмент источника
        <select
          value={value || ""}
          onFocus={() => show(value)}
          onChange={(e) => {
            update(e.target.value || null);
            show(e.target.value);
          }}
        >
          <option value="">Без привязки</option>
          {fragments.map((f) => (
            <option key={f.id} value={f.id}>
              {location(f)} · {f.text.slice(0, 32)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function show(id?: string | null) {
    focus(id);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "nearest" });
  }
  const download = useMutation({
    mutationFn: async () => {
      const id = program?.source_document_id || batch?.document_id;
      if (!id) return;
      const blob = await pipeline(pid).original(id);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = batch?.name || "document";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    },
  });
  const total = data.modules.reduce((n, m) => n + (m.total_hours ?? 0), 0);
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="review-grid">
        <section className="fragments">
          <h3 className="flex flex-wrap justify-between gap-2">
            Исходные фрагменты · {fragments.length}
            {(batch?.document_id || program?.source_document_id) && (
              <button
                className="text-link"
                disabled={download.isPending}
                onClick={() => download.mutate()}
                type="button"
              >
                Скачать оригинал
              </button>
            )}
          </h3>
          {download.error && <p role="alert">{download.error.message}</p>}
          {fragments.length ? (
            fragments.map((f) => (
              <article
                id={f.id}
                key={f.id}
                className={active === f.id ? "selected" : ""}
              >
                <strong>{location(f)}</strong>
                {f.cells ? (
                  <div className="overflow-auto">
                    <table>
                      <tbody>
                        {f.cells.map((row, i) => (
                          <tr key={i}>
                            {row.map((cell, j) => (
                              <td key={j}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>{f.text}</p>
                )}
              </article>
            ))
          ) : (
            <p className="p-4">
              Нет извлечённого текста. Структура заполняется вручную.
            </p>
          )}
        </section>
        <fieldset disabled={!writable || save.isPending} className="plan">
          <h3>Учебная программа</h3>
          <label>
            Название программы
            <Input
              required
              maxLength={160}
              value={data.title}
              onChange={(e) => set({ ...data, title: e.target.value })}
            />
          </label>
          <div className="fields">
            <label>
              Код программы
              <Input
                value={data.code ?? ""}
                maxLength={32}
                onChange={(e) => set({ ...data, code: e.target.value || null })}
              />
            </label>
            <label>
              Всего часов
              <Input
                type="number"
                min={0}
                value={data.total_hours ?? ""}
                onChange={(e) =>
                  set({
                    ...data,
                    total_hours: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </label>
          </div>
          <label>
            Квалификация
            <Input
              value={data.qualification ?? ""}
              onChange={(e) =>
                set({ ...data, qualification: e.target.value || null })
              }
            />
          </label>
          <div className="flex items-center justify-between">
            <h3>Модули · {data.modules.length}</h3>
            <span className="badge">
              Часы по модулям ·{" "}
              {data.modules.some((m) => m.total_hours != null) ? total : "—"}
            </span>
          </div>
          {data.modules.map((m, i) => {
            function patch(delta: Partial<Unit>) {
              set({
                ...data,
                modules: data.modules.map((u, k) =>
                  k === i ? { ...u, ...delta } : u,
                ),
              });
            }
            const over =
              m.total_hours != null &&
              (m.practice_hours || 0) +
                (m.theory_hours || 0) +
                (m.assessment_hours || 0) >
                m.total_hours;
            return (
              <details open key={m.id || i} className="unit">
                <summary>
                  Модуль {i + 1}
                  <ChevronDown size={16} />
                </summary>
                <div className="grid min-w-0 gap-3">
                  <label>
                    Название модуля
                    <Input
                      required
                      value={m.title}
                      onChange={(e) => patch({ title: e.target.value })}
                    />
                  </label>
                  <label>
                    Код модуля
                    <Input
                      value={m.code ?? ""}
                      onChange={(e) => patch({ code: e.target.value || null })}
                    />
                  </label>
                  <label>
                    Описание и теоретические темы
                    <textarea
                      value={m.description ?? ""}
                      onChange={(e) =>
                        patch({ description: e.target.value || null })
                      }
                    />
                  </label>
                  <div className="hours">
                    {(Object.keys(titles) as (keyof Hours)[]).map((k) => (
                      <label key={k}>
                        {titles[k]}
                        <Input
                          type="number"
                          min={0}
                          max={1000000}
                          value={m[k] ?? ""}
                          onChange={(e) =>
                            patch({
                              [k]: e.target.value
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  {over && <p role="alert">Сумма часов больше объёма модуля</p>}
                  {evidence(m.evidence_fragment_id, (id) =>
                    patch({ evidence_fragment_id: id }),
                  )}
                  {m.outcomes.map((o, j) => {
                    const change = (name: string, value: string | null) =>
                      patch({
                        outcomes: m.outcomes.map((r, k) =>
                          k === j ? { ...r, [name]: value } : r,
                        ),
                      });
                    return (
                      <div className="outcome" key={o.id || j}>
                        <div className="flex items-center justify-between">
                          <b>Результат обучения {j + 1}</b>
                          <Button
                            variant="ghost"
                            type="button"
                            size="icon-sm"
                            aria-label="Удалить результат"
                            onClick={() =>
                              patch({
                                outcomes: m.outcomes.filter((_, k) => k !== j),
                              })
                            }
                          >
                            <Trash2 />
                          </Button>
                        </div>
                        <label>
                          Код результата
                          <Input
                            value={o.code ?? ""}
                            onChange={(e) =>
                              change("code", e.target.value || null)
                            }
                          />
                        </label>
                        {(
                          [
                            ["description", "Результат обучения"],
                            ["practical_tasks", "Практические задания"],
                            ["assessment_criteria", "Критерии оценивания"],
                          ] as const
                        ).map(([k, t]) => (
                          <label key={k}>
                            {t}
                            <textarea
                              required={k === "description"}
                              value={o[k] ?? ""}
                              onChange={(e) =>
                                change(k, e.target.value || null)
                              }
                            />
                          </label>
                        ))}
                        {evidence(o.evidence_fragment_id, (id) =>
                          change("evidence_fragment_id", id),
                        )}
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap justify-between gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        patch({
                          outcomes: [...m.outcomes, { description: "" }],
                        })
                      }
                    >
                      <Plus />
                      Результат обучения
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        set({
                          ...data,
                          modules: data.modules.filter((_, k) => k !== i),
                        })
                      }
                    >
                      <Trash2 />
                      Удалить модуль
                    </Button>
                  </div>
                </div>
              </details>
            );
          })}
          {writable && (
            <Button
              variant="outline"
              type="button"
              onClick={() =>
                set({
                  ...data,
                  modules: [...data.modules, { title: "", outcomes: [] }],
                })
              }
            >
              <Plus />
              Добавить модуль
            </Button>
          )}
        </fieldset>
      </div>
      {save.error && <p role="alert">{save.error.message}</p>}
      {writable && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Отмена
          </Button>
          <Button
            disabled={save.isPending || (!!batch && !data.modules.length)}
          >
            {batch ? "Подтвердить импорт" : "Сохранить структуру"}
          </Button>
        </div>
      )}
    </form>
  );
}
