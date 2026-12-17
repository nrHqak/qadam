import {
  BookOpen,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  FileChartColumn,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  X,
} from "lucide-react";
import { Dialog, DropdownMenu as MenuUI } from "radix-ui";
import Link from "next/link";
import { useContext, useState } from "react";
import { supabase, type Account, type Project, type College } from "@/lib/api";
import { pages, roles, type Page } from "@/lib/ru";
import { Button } from "./ui/button";
import { usePhoto } from "./profile-photo";
import { Selection } from "./providers";
import { Logo } from "./logo";

export const icons = {
  dashboard: LayoutDashboard,
  market: BriefcaseBusiness,
  programs: BookOpen,
  analysis: ChartNoAxesCombined,
  curriculum: Layers3,
  interview: Mic,
  reports: FileChartColumn,
  settings: Settings,
};
/** Short labels for navigation; page headers use the full titles from `pages`. */
const short: Partial<Record<Page, string>> = { programs: "Программы" };
const groups: { label: string | null; items: Page[] }[] = [
  { label: null, items: ["dashboard"] },
  { label: "Данные", items: ["market", "programs"] },
  { label: "Решения", items: ["analysis", "curriculum"] },
  { label: "Практика", items: ["interview", "reports"] },
];

export function MenuList({
  trigger,
  children,
  align = "end",
}: {
  trigger: React.ReactElement;
  children: React.ReactNode;
  align?: "start" | "end";
}) {
  return (
    <MenuUI.Root>
      <MenuUI.Trigger asChild>{trigger}</MenuUI.Trigger>
      <MenuUI.Portal>
        <MenuUI.Content
          className="popup"
          sideOffset={6}
          collisionPadding={12}
          align={align}
        >
          {children}
        </MenuUI.Content>
      </MenuUI.Portal>
    </MenuUI.Root>
  );
}
export const Option = MenuUI.Item;
export function Modal({
  wide = false,
  sheet = false,
  title,
  close,
  children,
}: {
  wide?: boolean;
  sheet?: boolean;
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content
          aria-describedby={undefined}
          className={"modal" + (wide ? " wide" : "") + (sheet ? " sheet" : "")}
        >
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="pt-1">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Закрыть"
                className="-mr-1"
              >
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ProjectMenu({
  college,
  projects,
  project,
  trigger,
}: {
  college: College;
  projects: Project[];
  project?: Project;
  trigger: React.ReactElement;
}) {
  const { choose } = useContext(Selection);
  return (
    <MenuList trigger={trigger} align="start">
      <small>Проекты колледжа</small>
      {projects.map((p) => (
        <Option key={p.id} onSelect={() => choose(college.id, p.id)}>
          {p.title}
          {project?.id === p.id && <Check />}
        </Option>
      ))}
      {college.role !== "student" && (
        <Option asChild>
          <Link href="/settings">
            <Settings />
            Управление проектами
          </Link>
        </Option>
      )}
    </MenuList>
  );
}

export function Shell({
  page,
  account,
  college,
  projects,
  project,
  actions,
  children,
}: {
  page: Page;
  account: Account;
  college: College;
  projects: Project[];
  project?: Project;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const photo = usePhoto(account.id);
  const [mobile, setMobile] = useState(false);
  const [help, setHelp] = useState(false);
  const { choose, collapsed, setCollapsed } = useContext(Selection);
  const student = college.role === "student";
  function nav(key: Page) {
    if (student && key !== "interview") return null;
    const Icon = icons[key];
    const title = short[key] ?? pages[key];
    return (
      <Link
        key={key}
        href={"/" + key}
        title={title}
        aria-current={page === key ? "page" : undefined}
        onClick={() => setMobile(false)}
      >
        <Icon />
        <span>{title}</span>
      </Link>
    );
  }
  const side = (
    <>
      <Link href="/" className="brand" aria-label="Qadam — на главную">
        <Logo tone="light" />
      </Link>
      <MenuList
        align="start"
        trigger={
          <button className="college" aria-label="Выбрать колледж">
            <span title={college.name}>
              {college.name}
              <small>{college.region}</small>
            </span>
            <ChevronsUpDown size={14} />
          </button>
        }
      >
        <small>Колледжи</small>
        {account.colleges.map((c) => (
          <Option key={c.id} onSelect={() => choose(c.id, "")}>
            {c.name}
            {c.id === college.id && <Check />}
          </Option>
        ))}
      </MenuList>
      <div className="project-pick">
        <ProjectMenu
          college={college}
          projects={projects}
          project={project}
          trigger={
            <button className="college" aria-label="Проект">
              <span>
                {project?.title ?? "Выберите проект"}
                <small>Проект</small>
              </span>
              <ChevronsUpDown size={14} />
            </button>
          }
        />
      </div>
      <nav aria-label="Разделы">
        {groups.map((g) => {
          const items = g.items.map(nav).filter(Boolean);
          if (!items.length) return null;
          return (
            <div key={g.items[0]} className="grid gap-px">
              {g.label && !student && <small>{g.label}</small>}
              {items}
            </div>
          );
        })}
      </nav>
      <nav className="foot" aria-label="Служебное">
        {nav("settings")}
        <button
          title="Справка"
          onClick={() => {
            setMobile(false);
            setHelp(true);
          }}
        >
          <CircleHelp />
          <span>Справка</span>
        </button>
        <button
          className="desktop"
          title={collapsed ? "Развернуть панель" : "Свернуть панель"}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          <span>Свернуть панель</span>
        </button>
      </nav>
    </>
  );
  return (
    <div className={collapsed ? "frame folded" : "frame"}>
      <a href="#main" className="skip">
        К содержанию
      </a>
      <aside className="sidebar desktop">{side}</aside>
      <Dialog.Root open={mobile} onOpenChange={setMobile}>
        <Dialog.Portal>
          <Dialog.Overlay className="veil" />
          <Dialog.Content
            className="sidebar drawer"
            aria-describedby={undefined}
          >
            <Dialog.Title className="sr-only">Меню</Dialog.Title>
            <Dialog.Close
              aria-label="Закрыть меню"
              className="absolute top-5 right-4 text-white"
            >
              <X size={19} />
            </Dialog.Close>
            {side}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="min-w-0">
        <header className="topbar">
          <Button
            className="mobile"
            variant="ghost"
            size="icon-sm"
            aria-label="Меню"
            onClick={() => setMobile(true)}
          >
            <Menu />
          </Button>
          <div className="crumbs">
            {!student && (
              <>
                <ProjectMenu
                  college={college}
                  projects={projects}
                  project={project}
                  trigger={
                    <button
                      className="project-switch"
                      aria-label="Выбрать проект"
                    >
                      <span className="truncate">
                        {project?.title ?? "Выберите проект"}
                      </span>
                      <ChevronDown size={14} className="shrink-0" />
                    </button>
                  }
                />
                <ChevronRight size={14} />
              </>
            )}
            <h1>{pages[page]}</h1>
          </div>
          <div className="actions">
            {actions}
            {account.demo && (
              <span
                className="demo"
                title="Демонстрационный аккаунт. Синтетические вакансии помечены отдельно"
              >
                Демо<span>режим</span>
              </span>
            )}
            <MenuList
              trigger={
                <button className="profile" aria-label="Профиль">
                  <i
                    style={
                      photo.data
                        ? { backgroundImage: "url(" + photo.data + ")" }
                        : undefined
                    }
                  >
                    {!photo.data &&
                      account.name
                        .split(" ")
                        .slice(0, 2)
                        .map((x) => x[0])}
                  </i>
                  <span>
                    {account.name}
                    <small>{roles[college.role]}</small>
                  </span>
                </button>
              }
            >
              <small>
                {account.name} · {roles[college.role]}
              </small>
              {!student && (
                <Option asChild>
                  <Link href="/settings">
                    <Settings />
                    Настройки
                  </Link>
                </Option>
              )}
              {supabase && (
                <Option onSelect={() => void supabase?.auth.signOut()}>
                  <LogOut />
                  Выйти
                </Option>
              )}
            </MenuList>
          </div>
        </header>
        <main className="content" id="main">
          {children}
        </main>
      </div>
      {help && (
        <Modal title="Как работать с проектом" close={() => setHelp(false)}>
          <p>
            Проект объединяет выборку вакансий, программы и результаты анализа.
            Переключайте проекты в верхней строке, рядом с названием раздела.
          </p>
          <ol className="grid list-decimal gap-1.5 pl-5 text-slate-600">
            <li>Импортируйте вакансии в разделе «Рынок труда».</li>
            <li>Загрузите программу и проверьте её структуру.</li>
            <li>Запустите анализ компетенций и подтвердите доказательства.</li>
            <li>
              Подготовьте изменение программы и отправьте на согласование.
            </li>
            <li>
              Назначьте практическое собеседование по утверждённой версии.
            </li>
          </ol>
          {account.demo && (
            <p>
              Вымышленные вакансии помечены отметкой «Демо». Источник
              импортированной вакансии указан в её карточке.
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
