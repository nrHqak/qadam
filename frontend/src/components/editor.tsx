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
    mutationFn: async (body: Record<string, string> | null) => {
      if (!body && item) return api.remove(kind, pid, item.id);
      return api.save(kind, pid, item?.id, {
        ...body,
        ...(kind === "projects" && !item ? { college_id: college.id } : {}),
      });
    },
    onSuccess: async (result) => {
      await query.invalidateQueries();
      if (kind === "projects" && result) choose(result.id);
      close();
    },
  });
  return (
    <Modal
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
            if (!readonly)
              mutation.mutate(
                Object.fromEntries(
                  Array.from(new FormData(e.currentTarget), ([k, v]) => [
                    k,
                    String(v).trim(),
                  ]),
                ),
              );
          }}
        >
          <fieldset
            className="grid gap-4"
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
                    required
                    name="city"
                    maxLength={100}
                    defaultValue={job?.city}
                  />
                </label>
                <label>
                  Опыт работы
                  <select name="experience" defaultValue={job?.experience}>
                    {Object.entries(experience).map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {kind === "programs" && (
              <label>
                Код программы
                <Input
                  required
                  name="code"
                  maxLength={32}
                  defaultValue={item && "code" in item ? item.code : ""}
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
