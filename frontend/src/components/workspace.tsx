"use client";
import { useContext, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  MapPin,
  Plus,
  School,
} from "lucide-react";
import {
  api,
  supabase,
  type Catalog,
  type College,
  type Project,
} from "@/lib/api";
import { pages, purpose, roles, type Page } from "@/lib/ru";
import { Loading, Selection } from "./providers";
import { MenuList, Option, Shell, icons } from "./shell";
import { Button } from "./ui/button";
import { Editor, type Edit } from "./editor";
import { Overview, Vacancies } from "./dashboard";
import { Pipeline, ModulesButton } from "./pipeline";
import { ProfilePhoto } from "./profile-photo";

import dynamic from "next/dynamic";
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
      <div className="center flex-col" role="alert">
        {err.message}
        <Button
          onClick={() => {
            void projects.refetch();
            void account.refetch();
          }}
        >
          Повторить
        </Button>
        {supabase && (
          <Button onClick={() => void supabase?.auth.signOut()}>Выйти</Button>
        )}
      </div>
    );
  if (!account.data || !projects.data) return <Loading />;
  if (!college)
    return (
      <div className="center flex-col">
        Для доступа обратитесь к администратору колледжа.
        {supabase && (
          <Button onClick={() => void supabase?.auth.signOut()}>Выйти</Button>
        )}
      </div>
    );
  if (college.role === "student") page = "interview";
  const writable = college.role === "admin" || college.role === "editor";
  const adding = {
    market: "vacancies",
    programs: "programs",
    settings: "projects",
  } as const;
  const action =
    page === "market" || page === "programs" || page === "settings"
      ? adding[page]
      : null;
  const createProject = (
    <Button onClick={() => setEdit({ kind: "projects" })}>
      <Plus />
      Новый проект
    </Button>
  );
  return (
    <Shell
      page={page}
      account={account.data}
      college={college}
      projects={list}
      project={project}
    >
      <div className="title-row">
        <div>
          <h1>{pages[page]}</h1>
          <div className="subtitle">
            <MapPin size={15} />
            <b className="text-xs font-normal sm:text-[13px]">
              {college.region}
            </b>
            <span>·</span>
            <School size={15} />
            {college.name}
          </div>
        </div>
        {writable &&
          (!project ? (
            createProject
          ) : page === "dashboard" ? (
            <MenuList
              trigger={
                <Button className="add">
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
          ) : action ? (
            <Button onClick={() => setEdit({ kind: action })}>
              <Plus />
              {page === "market"
                ? "Добавить вакансию"
                : page === "programs"
                  ? "Добавить программу"
                  : "Новый проект"}
            </Button>
          ) : null)}
      </div>
      {page === "settings" ? (
        <Settings
          college={college}
          projects={list}
          open={setEdit}
          user={account.data.id}
        />
      ) : !project ? (
        <div className="center panel">
          {college.role === "student"
            ? "Вам пока не назначены собеседования"
            : "В колледже пока нет проектов"}
        </div>
      ) : (
        <Content
          writable={writable}
          page={page}
          key={project.id}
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
    enabled: page === "dashboard" || page === "programs" || page === "analysis",
  });
  const catalog = useQuery({
    queryKey: ["catalog", pid],
    queryFn: () => api.catalog(pid),
    enabled: ["dashboard", "market", "programs", "curriculum"].includes(page),
  });
  const Icon = icons[page];
  const failed = [jobs, programs, catalog].find(
    (q) => q.isError && q.isEnabled,
  );
  if (failed)
    return (
      <div className="panel center flex-col" role="alert">
        {failed.error?.message}
        <Button onClick={() => void failed.refetch()}>Повторить</Button>
      </div>
    );
  if (page === "interview") return <Interview pid={pid} writable={writable} />;
  if (page === "curriculum")
    return (
      <>
        <Curriculum pid={pid} writable={writable} />
        {catalog.data && catalog.data.modules.length > 0 && (
          <details className="panel">
            <summary className="cursor-pointer p-4 font-medium">
              Текущие модули · {catalog.data.modules.length}
            </summary>
            <Modules catalog={catalog.data} />
          </details>
        )}
      </>
    );
  if (page === "analysis")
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
  if (page === "dashboard" || page === "market") {
    if (!jobs.data || !catalog.data) return <Loading />;
    const props = {
      jobs: jobs.data,
      catalog: catalog.data,
      open: (item: (typeof jobs.data)[number]) =>
        open({ kind: "vacancies", item }),
    };
    return page === "market" ? (
      <>
        <Pipeline pid={pid} jobs={jobs.data} writable={writable} />
        <Vacancies {...props} />
      </>
    ) : programs.data ? (
      <Overview pid={pid} {...props} programs={programs.data.length} />
    ) : (
      <Loading />
    );
  }
  if (page === "programs") {
    if (!programs.data || !catalog.data) return <Loading />;
    return (
      <>
        <Pipeline pid={pid} writable={writable} program />
        <section className="panel">
          <div className="panel-head">
            <h2>Программы проекта</h2>
          </div>
          {programs.data.length ? (
            programs.data.map((item) => (
              <div className="program-row" key={item.id}>
                <button
                  className="line"
                  onClick={() => open({ kind: "programs", item })}
                >
                  <BookOpen />
                  <span>
                    {item.code ? item.code + " · " : ""}
                    {item.title}{" "}
                    {item.total_hours != null
                      ? " · " + item.total_hours + " ч"
                      : ""}
                  </span>
                  <ChevronRight />
                </button>
                <ModulesButton program={item} pid={pid} writable={writable} />
              </div>
            ))
          ) : (
            <p className="center">Пока нет программ</p>
          )}
          <Modules catalog={catalog.data} />
        </section>
      </>
    );
  }
  if (page === "settings") return null;
  return (
    <section className="panel empty">
      <i className="square tone0">
        <Icon />
      </i>
      <h2>{pages[page]}</h2>
      <p>{purpose[page]}</p>
    </section>
  );
}
function Modules({ catalog }: { catalog: Catalog }) {
  return catalog.modules.length ? (
    <>
      <div className="panel-head">
        <h2>Учебные модули проекта</h2>
      </div>
      {catalog.modules.map((m, i) => (
        <div key={i} className="line">
          {i + 1}. {m.title}
        </div>
      ))}
    </>
  ) : null;
}
function Settings({
  college,
  projects,
  open,
  user,
}: {
  college: College;
  projects: Project[];
  open: (e: Edit) => void;
  user: string;
}) {
  return (
    <>
      <section className="panel p-6">
        <h2>{college.name}</h2>
        <p className="mt-2 text-slate-600">{roles[college.role]}</p>
        {supabase && <ProfilePhoto user={user} />}
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>Проекты</h2>
        </div>
        {projects.map((item) => (
          <button
            key={item.id}
            className="line"
            onClick={() => open({ item, kind: "projects" })}
          >
            {item.title}
            <ArrowRight />
          </button>
        ))}
        {!projects.length && <p className="center">Пока нет проектов</p>}
      </section>
    </>
  );
}
