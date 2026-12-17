import { ChevronRight } from "lucide-react";
import { supabase, type College, type Project } from "@/lib/api";
import { date, roles } from "@/lib/ru";
import { ProfilePhoto } from "./profile-photo";
import type { Edit } from "./editor";

export function Settings({
  college,
  projects,
  current,
  open,
  user,
  writable,
}: {
  college: College;
  projects: Project[];
  current?: string;
  open: (e: Edit) => void;
  user: string;
  writable: boolean;
}) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <section className="panel">
        <div className="panel-head">
          <h2>Колледж</h2>
        </div>
        <dl className="grid gap-3 p-4 text-sm">
          <div>
            <dt className="field-label">Название</dt>
            <dd>{college.name}</dd>
          </div>
          <div>
            <dt className="field-label">Регион</dt>
            <dd>{college.region}</dd>
          </div>
          <div>
            <dt className="field-label">Ваша роль</dt>
            <dd>{roles[college.role]}</dd>
          </div>
        </dl>
        {supabase && (
          <div className="border-t px-4 pb-4">
            <ProfilePhoto user={user} />
          </div>
        )}
      </section>
      <section className="panel overflow-hidden">
        <div className="panel-head">
          <h2>
            Проекты <span className="count">{projects.length}</span>
          </h2>
        </div>
        {projects.map((item) => (
          <button
            key={item.id}
            className="line"
            onClick={() => open({ item, kind: "projects" })}
          >
            <span className="grid min-w-0 gap-0.5">
              <span className="flex flex-wrap items-center gap-2 font-medium">
                {item.title}
                {item.id === current && <span className="tag ok">Открыт</span>}
              </span>
              {item.description && (
                <span className="line-clamp-2 text-xs text-slate-500">
                  {item.description}
                </span>
              )}
            </span>
            <span className="ml-auto shrink-0 text-xs text-slate-500 max-sm:hidden">
              {date(item.updated_at)}
            </span>
            <ChevronRight />
          </button>
        ))}
        {!projects.length && (
          <p className="center">
            {writable
              ? "Пока нет проектов. Создайте первый кнопкой «Новый проект»."
              : "Пока нет проектов."}
          </p>
        )}
      </section>
    </div>
  );
}
