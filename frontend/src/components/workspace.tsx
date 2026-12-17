"use client";
import { useContext, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  BriefcaseBusiness,
  ChevronDown,
  FolderPlus,
  Plus,
} from "lucide-react";
import dynamic from "next/dynamic";
import { api, supabase } from "@/lib/api";
import { type Page } from "@/lib/ru";
import { Loading, Selection } from "./providers";
import { MenuList, Option, Shell } from "./shell";
import { Button } from "./ui/button";
import { Editor, type Edit } from "./editor";
import { Overview } from "./dashboard";
import { Market } from "./market";
import { Programs } from "./programs";
import { Settings } from "./settings";

const Interview = dynamic(() => import("./interview"), {
  ssr: false,
  loading: () => <Loading />,
});
const Curriculum = dynamic(() => import("./curriculum"), {
  ssr: false,
  loading: () => <Loading />,
});
const Analysis = dynamic(() => import("./analysis"), {
  ssr: false,
  loading: () => <Loading />,
});
const Reports = dynamic(() => import("./reports"), {
  ssr: false,
  loading: () => <Loading />,
});

function Blocked({ children }: { children: React.ReactNode }) {
  return (
    <div className="center min-h-dvh flex-col" role="alert">
      {children}
      {supabase && (
        <Button variant="outline" onClick={() => void supabase?.auth.signOut()}>
          Выйти
        </Button>
      )}
    </div>
  );
}

export function Workspace({ page }: { page: Page }) {
  const selection = useContext(Selection);
  const [edit, setEdit] = useState<Edit>();
  const account = useQuery({ queryKey: ["me"], queryFn: api.me });
  const projects = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const colleges = account.data?.colleges;
  const college =
    colleges?.find((c) => c.id === selection.college) ?? colleges?.[0];
  const list = projects.data?.filter((p) => p.college_id === college?.id) ?? [];
  const project = list.find((p) => p.id === selection.project) ?? list[0];
  const err = projects.error ?? account.error;
  if (err)
    return (
      <Blocked>
        <p>{err.message}</p>
        <Button
          onClick={() => {
            void projects.refetch();
            void account.refetch();
          }}
        >
          Повторить
        </Button>
      </Blocked>
    );
  if (!account.data || !projects.data)
    return (
      <div className="min-h-dvh">
        <Loading label="Открываем рабочее пространство…" />
      </div>
    );
  if (!college)
    return (
      <Blocked>
        <p>
          Ваша учётная запись пока не привязана к колледжу. Обратитесь к
          администратору колледжа.
        </p>
      </Blocked>
    );
  if (college.role === "student") page = "interview";
  const writable = college.role === "admin" || college.role === "editor";
  const label = (text: string) => (
    <span className="max-[960px]:sr-only">{text}</span>
  );
  const actions = !writable ? null : !project || page === "settings" ? (
    <Button size="sm" onClick={() => setEdit({ kind: "projects" })}>
      <Plus />
      {label("Новый проект")}
    </Button>
  ) : page === "dashboard" ? (
    <MenuList
      trigger={
        <Button size="sm">
          <Plus />
          Добавить <ChevronDown />
        </Button>
      }
    >
      <Option onSelect={() => setEdit({ kind: "vacancies" })}>
        <BriefcaseBusiness />
        Вакансию
      </Option>
      <Option onSelect={() => setEdit({ kind: "programs" })}>
        <BookOpen />
        Программу
      </Option>
      <Option onSelect={() => setEdit({ kind: "projects" })}>
        <FolderPlus />
        Проект
      </Option>
    </MenuList>
  ) : page === "market" ? (
    <Button
      size="sm"
      variant="outline"
      onClick={() => setEdit({ kind: "vacancies" })}
    >
      <Plus />
      {label("Добавить вакансию")}
    </Button>
  ) : page === "programs" ? (
    <Button
      size="sm"
      variant="outline"
      onClick={() => setEdit({ kind: "programs" })}
    >
      <Plus />
      {label("Добавить программу")}
    </Button>
  ) : null;
  return (
    <Shell
      page={page}
      account={account.data}
      college={college}
      projects={list}
      project={project}
      actions={actions}
    >
      {page === "settings" ? (
        <Settings
          college={college}
          projects={list}
          current={project?.id}
          open={setEdit}
          user={account.data.id}
          writable={writable}
        />
      ) : !project ? (
        <section className="panel empty">
          <h2>
            {college.role === "student"
              ? "Собеседований пока нет"
              : "В колледже пока нет проектов"}
          </h2>
          <p>
            {college.role === "student"
              ? "Когда преподаватель назначит практическое задание, оно появится здесь."
              : writable
                ? "Проект объединяет выборку вакансий, программы и результаты анализа. Создайте первый проект, чтобы начать."
                : "Попросите администратора колледжа создать проект."}
          </p>
          {writable && (
            <Button onClick={() => setEdit({ kind: "projects" })}>
              <Plus />
              Создать проект
            </Button>
          )}
        </section>
      ) : (
        <Content
          key={project.id}
          writable={writable}
          page={page}
          pid={project.id}
          open={setEdit}
        />
      )}
      {edit && (
        <Editor
          edit={edit}
          pid={project?.id ?? ""}
          college={college}
          close={() => setEdit(undefined)}
          choose={(id) => selection.choose(college.id, id)}
        />
      )}
    </Shell>
  );
}

function Content({
  writable,
  page,
  pid,
  open,
}: {
  page: Page;
  pid: string;
  writable: boolean;
  open: (e: Edit) => void;
}) {
  const jobs = useQuery({
    queryKey: ["vacancies", pid],
    queryFn: () => api.vacancies(pid),
    enabled: page === "dashboard" || page === "market" || page === "analysis",
  });
  const programs = useQuery({
    queryKey: ["programs", pid],
    queryFn: () => api.programs(pid),
    enabled: ["dashboard", "programs", "analysis"].includes(page),
  });
  const catalog = useQuery({
    queryKey: ["catalog", pid],
    queryFn: () => api.catalog(pid),
    enabled: ["dashboard", "market", "programs"].includes(page),
  });
  const failed = [jobs, programs, catalog].find(
    (q) => q.isError && q.isEnabled,
  );
  if (failed)
    return (
      <div className="panel center flex-col" role="alert">
        <p>{failed.error?.message}</p>
        <Button variant="outline" onClick={() => void failed.refetch()}>
          Повторить
        </Button>
      </div>
    );
  switch (page) {
    case "interview":
      return <Interview pid={pid} writable={writable} />;
    case "curriculum":
      return <Curriculum pid={pid} writable={writable} />;
    case "reports":
      return <Reports pid={pid} writable={writable} />;
    case "analysis":
      return jobs.data && programs.data ? (
        <Analysis
          key={pid}
          pid={pid}
          writable={writable}
          jobs={jobs.data}
          programs={programs.data}
        />
      ) : (
        <Loading />
      );
    case "dashboard":
      return jobs.data && catalog.data && programs.data ? (
        <Overview
          pid={pid}
          jobs={jobs.data}
          catalog={catalog.data}
          programs={programs.data}
          writable={writable}
        />
      ) : (
        <Loading />
      );
    case "market":
      return jobs.data && catalog.data ? (
        <Market
          pid={pid}
          jobs={jobs.data}
          catalog={catalog.data}
          writable={writable}
          edit={(item) => open({ kind: "vacancies", item })}
        />
      ) : (
        <Loading />
      );
    case "programs":
      return programs.data && catalog.data ? (
        <Programs
          pid={pid}
          programs={programs.data}
          writable={writable}
          edit={(item) => open({ kind: "programs", item })}
        />
      ) : (
        <Loading />
      );
    default:
      return null;
  }
}
