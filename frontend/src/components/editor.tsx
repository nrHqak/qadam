import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { api, type College, type Entity, type Kind } from "@/lib/api";
import { experience } from "@/lib/ru";
import { Modal } from "./shell";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export type Edit = { kind: Kind; item?: Entity };
export function Editor({
  edit: { kind, item },
  college,
  pid,
  close,
  choose,
}: {
  edit: Edit;
  college: College;
  pid: string;
  close: () => void;
  choose: (id: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [acceptSimilar, setAcceptSimilar] = useState(false);
  const query = useQueryClient();
  const readonly = college.role === "viewer";
  const title =
    kind === "projects"
      ? "Проект"
      : kind === "vacancies"
        ? "Вакансия"
        : "Программа";
  const job = item && "city" in item ? item : undefined;
  const mutation = useMutation({
    mutationFn: async (body: Record<string, string | null> | null) => {
      if (!body && item) return api.remove(kind, pid, item.id);
      return api.save(
        kind,
        pid,
        item?.id,
        {
          ...body,
          ...(kind === "projects" && !item ? { college_id: college.id } : {}),
        },
        acceptSimilar,
      );
    },
    onSuccess: async (result) => {
      await query.invalidateQueries();
      if (kind === "projects" && result) choose(result.id);
      close();
    },
  });
  return (
    <Modal
      wide={kind === "vacancies" && !confirm}
      title={confirm ? "Удалить запись?" : title}
      close={() => {
        if (!mutation.isPending) close();
      }}
    >
      {confirm ? (
        <>
          <p>
            «{item?.title}» и все связанные данные будут удалены без возможности
            восстановления.
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Отмена
            </Button>
            <Button
              variant="destructive"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(null)}
            >
              Удалить
            </Button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!readonly) {
              const values: Record<string, string | null> = Object.fromEntries(
                Array.from(new FormData(e.currentTarget), ([k, v]) => [
                  k,
                  k === "raw_text" ? String(v) : String(v).trim(),
                ]),
              );
              for (const key of Object.keys(values))
                if (!values[key] && key !== "description") values[key] = null;
              mutation.mutate(values);
            }
          }}
        >
          {job && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="badge">{job.is_demo ? "Демо" : job.source}</span>
              {job.source_url && (
                <a
                  className="text-link"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={job.source_url}
                >
                  Первоисточник ↗
                </a>
              )}
              {job.imported_at && (
                <span>
                  Импорт · {new Date(job.imported_at).toLocaleString("ru-RU")}
                </span>
              )}
            </div>
          )}
          <fieldset
            className={
              kind === "vacancies" ? "grid gap-4 vacancy-form" : "grid gap-4"
            }
            disabled={readonly || mutation.isPending}
          >
            <label>
              Название
              <Input
                name="title"
                required
                pattern=".*\S.*"
                maxLength={160}
                defaultValue={item?.title}
              />
            </label>
            {kind === "vacancies" && (
              <>
                <label>
                  Работодатель
                  <Input
                    required
                    name="employer"
                    maxLength={160}
                    defaultValue={job?.employer}
                  />
                </label>
                <label>
                  Город
                  <Input
                    name="city"
                    maxLength={100}
                    defaultValue={job?.city ?? ""}
                  />
                </label>
                <label>
                  Квалификация
                  <Input
                    name="qualification"
                    maxLength={180}
                    defaultValue={job?.qualification ?? ""}
                  />
                </label>
                <label>
                  Опыт работы
                  <select
                    name="experience"
                    defaultValue={job?.experience ?? ""}
                  >
                    <option value="">Не указан</option>
                    {Object.entries(experience).map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="fields">
                  <label>
                    Регион
                    <Input name="region" defaultValue={job?.region ?? ""} />
                  </label>
                  <label>
                    Дата публикации
                    <Input
                      type="date"
                      name="published_at"
                      defaultValue={job?.published_at ?? ""}
                    />
                  </label>
                  <label>
                    Зарплата от, ₸
                    <Input
                      type="number"
                      min={0}
                      name="salary_min"
                      defaultValue={job?.salary_min ?? ""}
                    />
                  </label>
                  <label>
                    Зарплата до, ₸
                    <Input
                      type="number"
                      min={0}
                      name="salary_max"
                      defaultValue={job?.salary_max ?? ""}
                    />
                  </label>
                </div>
                <label>
                  Занятость
                  <Input
                    name="employment_type"
                    defaultValue={job?.employment_type ?? ""}
                  />
                </label>
                <label>
                  Ссылка на источник
                  <Input
                    name="source_url"
                    type="url"
                    defaultValue={job?.source_url ?? ""}
                  />
                </label>
                <label>
                  Требования
                  <textarea
                    name="requirements"
                    defaultValue={job?.requirements ?? ""}
                  />
                </label>
                <label>
                  Обязанности
                  <textarea
                    name="responsibilities"
                    defaultValue={job?.responsibilities ?? ""}
                  />
                </label>
                <label>
                  Исходный текст
                  <textarea
                    name="raw_text"
                    rows={5}
                    defaultValue={job?.raw_text ?? ""}
                  />
                </label>
              </>
            )}
            {kind === "programs" && (
              <label>
                Код программы
                <Input
                  name="code"
                  maxLength={32}
                  defaultValue={item && "code" in item ? (item.code ?? "") : ""}
                />
              </label>
            )}
            <label>
              Описание
              <textarea
                rows={3}
                maxLength={5000}
                name="description"
                defaultValue={item?.description}
              />
            </label>
            {kind === "vacancies" &&
              !item &&
              mutation.error?.message.startsWith("Совпадают") && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={acceptSimilar}
                    onChange={(e) => setAcceptSimilar(e.target.checked)}
                  />{" "}
                  Это отдельная вакансия
                </label>
              )}
            {!readonly && (
              <div className="flex items-center gap-2 pt-2">
                {item && (kind !== "projects" || college.role === "admin") && (
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label="Удалить запись"
                    className="text-destructive"
                    onClick={() => setConfirm(true)}
                  >
                    <Trash2 />
                  </Button>
                )}
                <div className="grow" />
                <Button type="button" variant="outline" onClick={close}>
                  Отмена
                </Button>
                <Button type="submit">{item ? "Сохранить" : "Создать"}</Button>
              </div>
            )}
          </fieldset>
        </form>
      )}
      {mutation.error && <p role="alert">{mutation.error.message}</p>}
    </Modal>
  );
}
