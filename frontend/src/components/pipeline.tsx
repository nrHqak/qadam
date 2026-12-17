import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UploadCloud,
  Link2,
  FileSpreadsheet,
  Text,
  History,
  ChevronRight,
  FileText,
  LoaderCircle,
} from "lucide-react";
import { type Batch, type Program, type Vacancy, pipeline } from "@/lib/api";
import { date } from "@/lib/ru";
import { Modal } from "./shell";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { ProgramEditor } from "./program-editor";

const status: Record<string, string> = {
  pending: "Ожидание",
  processing: "Обработка",
  review_required: "На проверке",
  completed: "Завершён",
  failed: "Ошибка",
};
const labels: Record<string, string> = {
  new: "Новая",
  duplicate: "Дубликат",
  review: "Возможный дубль",
  update: "Новая версия",
  error: "Ошибка",
  imported: "Добавлена",
  skipped: "Пропущена",
  updated: "Обновлена",
};
const metrics: Record<string, string> = {
  total: "Всего",
  new: "Новых",
  imported: "Добавлено",
  updated: "Обновлено",
  duplicates: "Дубликаты",
  review: "На проверку",
  errors: "Ошибки",
  skipped: "Пропущено",
  modules: "Модули",
  fragments: "Фрагменты",
  outcomes: "Результаты",
};

function Picker({ program }: { program: boolean }) {
  const [file, setFile] = useState<File>();
  const [drag, setDrag] = useState(false);
  return (
    <label
      className={"drop " + (drag ? "drag" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const input = e.currentTarget.querySelector("input")!;
        input.files = e.dataTransfer.files;
        setFile(input.files[0]);
      }}
    >
      <UploadCloud size={28} />
      <strong>
        {file?.name || "Перетащите файл или выберите на устройстве"}
      </strong>
      <span>
        {program
          ? "PDF, DOCX или TXT до 10 МБ"
          : "CSV или JSON до 2 МБ · до 500 вакансий"}
      </span>
      <input
        className="sr-only"
        aria-label="Выберите файл"
        type="file"
        name="file"
        required
        accept={program ? ".pdf,.docx,.txt" : ".csv,.json"}
        onChange={(e) => setFile(e.target.files?.[0])}
      />
    </label>
  );
}
export function Pipeline({
  pid,
  program = false,
  writable,
  jobs = [],
}: {
  pid: string;
  program?: boolean;
  writable: boolean;
  jobs?: Vacancy[];
}) {
  const api = pipeline(pid);
  const query = useQueryClient();
  const [view, setView] = useState<"upload" | "history" | "batch" | null>(null);
  const [method, setMethod] = useState("file");
  const [batch, setBatch] = useState<Batch>();
  const history = useQuery({
    queryKey: ["history", pid],
    queryFn: api.history,
  });
  const items =
    history.data?.filter(
      (b) => b.kind === (program ? "program" : "vacancies"),
    ) ?? [];
  const pending = items.filter((b) => b.status === "review_required").length;
  const load = useMutation({
    mutationFn: (input: string | FormData) => {
      if (typeof input === "string") return api.details(input);
      if (program) return api.upload("/documents", input);
      if (method === "url")
        return api.upload("/vacancies/import-url", {
          url: String(input.get("url")).trim(),
        });
      return api.upload("/vacancies/import", input);
    },
    onSuccess: (b) => {
      setBatch(b);
      setView("batch");
      void query.invalidateQueries({ queryKey: ["history", pid] });
      void query.invalidateQueries({ queryKey: ["catalog", pid] });
    },
  });
  function close() {
    if (!load.isPending) {
      setView(null);
      setBatch(undefined);
      load.reset();
    }
  }
  const title = program ? "Импорт программы" : "Импорт вакансий";
  return (
    <div className="panel sourcebar">
      <div>
        <i className="square tone0">
          {program ? <FileText /> : <FileSpreadsheet />}
        </i>
        <div>
          <h2>{program ? "Документы программ" : "Источники вакансий"}</h2>
          <p>
            {pending
              ? "Ожидают проверки · " + pending
              : program
                ? "PDF, DOCX, TXT · до 10 МБ"
                : "Enbek.kz, текст, CSV или JSON"}
          </p>
        </div>
      </div>
      <div>
        <Button variant="outline" onClick={() => setView("history")}>
          <History />
          История{items.length ? " · " + items.length : ""}
        </Button>
        {writable && (
          <Button
            onClick={() => {
              setMethod("file");
              setView("upload");
            }}
          >
            <UploadCloud />
            {program ? "Загрузить документ" : "Импорт вакансий"}
          </Button>
        )}
      </div>
      {view && (
        <Modal
          wide={
            view === "batch" &&
            !!batch &&
            (!!batch.payload.rows || !!batch.payload.program)
          }
          title={
            view === "history"
              ? "История импорта"
              : view === "batch"
                ? (batch?.name ?? title)
                : title
          }
          close={close}
        >
          {view === "history" && (
            <div>
              {items.map((b) => (
                <button
                  className="batchline"
                  key={b.id}
                  disabled={load.isPending}
                  onClick={() => load.mutate(b.id)}
                >
                  <span>
                    {b.name}
                    <small>{date(b.created_at)}</small>
                  </span>
                  <span className={"tag " + b.status}>{status[b.status]}</span>
                  <ChevronRight size={15} />
                </button>
              ))}
              {!items.length && (
                <p>{history.error?.message || "Пока нет импортов"}</p>
              )}
            </div>
          )}
          {view === "upload" && (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                load.mutate(new FormData(e.currentTarget));
              }}
            >
              {!program && (
                <div className="methods">
                  {[
                    { k: "file", t: "Файл", I: FileSpreadsheet },
                    { k: "url", t: "Ссылка", I: Link2 },
                    { k: "text", t: "Текст", I: Text },
                  ].map(({ k, t, I }) => (
                    <button
                      type="button"
                      key={k}
                      aria-pressed={k === method}
                      onClick={() => setMethod(k)}
                    >
                      <I size={16} />
                      {t}
                    </button>
                  ))}
                </div>
              )}
              {method === "file" ? (
                <>
                  <Picker program={program} />
                  <p className="text-xs">
                    {program
                      ? "После загрузки проверьте модули и результаты обучения. Скан без текста можно заполнить вручную."
                      : "UTF-8. Для CSV укажите заголовки title, employer, region, raw_text. Для JSON используйте массив объектов. Обязательны title и employer."}
                  </p>
                </>
              ) : method === "url" ? (
                <label>
                  Ссылка на вакансию Enbek.kz
                  <Input
                    type="url"
                    name="url"
                    required
                    placeholder="https://www.enbek.kz/ru/vacancy/…"
                  />
                </label>
              ) : (
                <>
                  <label>
                    Оригинальный текст
                    <textarea
                      name="raw_text"
                      required
                      rows={5}
                      placeholder="Должность, работодатель, требования…"
                    />
                  </label>
                  <div className="fields">
                    <label>
                      Должность
                      <Input name="title" />
                    </label>
                    <label>
                      Работодатель
                      <Input name="employer" />
                    </label>
                    <label>
                      Регион
                      <Input name="region" />
                    </label>
                    <label>
                      Дата публикации
                      <Input name="published_at" type="date" />
                    </label>
                  </div>
                  <label>
                    Первоисточник
                    <Input type="url" name="source_url" />
                  </label>
                  <p className="text-xs">
                    Если должность или работодатель не указаны отдельными
                    строками с двоеточием, заполните их вручную.
                  </p>
                </>
              )}
              <Button disabled={load.isPending}>
                {load.isPending ? (
                  <>
                    <LoaderCircle className="animate-spin" />
                    Обработка…
                  </>
                ) : (
                  "Предпросмотр"
                )}
              </Button>
            </form>
          )}
          {view === "batch" && batch && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <span className={"tag " + batch.status}>
                  {status[batch.status]}
                </span>
                {batch.message && <p>{batch.message}</p>}
              </div>
              {batch.payload.rows ? (
                <Report
                  b={batch}
                  jobs={jobs}
                  pid={pid}
                  writable={writable}
                  done={setBatch}
                />
              ) : batch.payload.program ? (
                <ProgramEditor
                  pid={pid}
                  batch={batch}
                  writable={writable && batch.status === "review_required"}
                  close={close}
                />
              ) : (
                <Button
                  onClick={() => {
                    setView("upload");
                    if (!program) setMethod("text");
                  }}
                >
                  Повторить импорт
                </Button>
              )}
            </>
          )}
          {load.error && <p role="alert">{load.error.message}</p>}
        </Modal>
      )}
    </div>
  );
}

function Report({
  b,
  jobs,
  pid,
  writable,
  done,
}: {
  b: Batch;
  jobs: Vacancy[];
  pid: string;
  writable: boolean;
  done: (b: Batch) => void;
}) {
  const [decisions, set] = useState<Record<number, string>>({});
  const query = useQueryClient();
  const confirm = useMutation({
    mutationFn: () => pipeline(pid).confirm(b.id, { decisions }),
    onSuccess: (r) => {
      done(r);
      void query.invalidateQueries();
    },
  });
  const review = writable && b.status === "review_required";
  return (
    <>
      <div className="report">
        {Object.entries(metrics).map(
          ([k, label]) =>
            k in b.report && (
              <div key={k}>
                {label}
                <strong>{b.report[k]}</strong>
              </div>
            ),
        )}
      </div>
      <div className="rows">
        {b.payload.rows?.map((r) => {
          const v = r.data;
          const target = jobs.find((j) => j.id === r.target);
          return (
            <div key={r.number} className="result">
              <details>
                <summary>
                  {r.number}. {v?.title || r.error}{" "}
                  <span className={"tag " + r.state}>{labels[r.state]}</span>
                </summary>
                {v && (
                  <>
                    <p>
                      {[v.employer, v.region, v.city, v.source, v.published_at]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="whitespace-pre-wrap">
                      {v.raw_text ||
                        [
                          v.description,
                          v.requirements,
                          v.responsibilities,
                        ].join(" ")}
                    </p>
                    {v.source_url && (
                      <a
                        className="text-link"
                        href={v.source_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Первоисточник ↗
                      </a>
                    )}
                  </>
                )}
                {target && (
                  <div className="mt-3 rounded-lg bg-slate-50 p-3">
                    В проекте · {target.title}, {target.employer}
                    <p>{target.raw_text || target.description}</p>
                  </div>
                )}
              </details>
              {review && ["update", "review", "new"].includes(r.state) && (
                <select
                  aria-label={"Решение " + r.number}
                  value={
                    decisions[r.number] ??
                    (r.state === "new" ? "create" : "skip")
                  }
                  onChange={(e) =>
                    set({ ...decisions, [r.number]: e.target.value })
                  }
                >
                  <option value="skip">Пропустить</option>
                  {r.state === "update" ? (
                    <option value="update">Заменить данные</option>
                  ) : (
                    <option value="create">Добавить</option>
                  )}
                </select>
              )}
            </div>
          );
        })}
      </div>
      {review && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs">
            Совпадения пропускаются без вашего подтверждения.
          </p>
          <Button disabled={confirm.isPending} onClick={() => confirm.mutate()}>
            Подтвердить импорт
          </Button>
        </div>
      )}
      {confirm.error && <p role="alert">{confirm.error.message}</p>}
    </>
  );
}
export function ModulesButton({
  pid,
  program,
  writable,
}: {
  pid: string;
  program: Program;
  writable: boolean;
}) {
  const [opened, set] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => set(true)}>
        Структура
      </Button>
      {opened && (
        <Modal title="Структура программы" wide close={() => set(false)}>
          <ProgramEditor
            pid={pid}
            program={program}
            writable={writable}
            close={() => set(false)}
          />
        </Modal>
      )}
    </>
  );
}
