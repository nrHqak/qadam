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
  FolderClosed,
  GraduationCap,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PanelLeft,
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
export function MenuList({
  trigger,
  children,
}: {
  trigger: React.ReactElement;
  children: React.ReactNode;
}) {
  return (
    <MenuUI.Root>
      <MenuUI.Trigger asChild>{trigger}</MenuUI.Trigger>
      <MenuUI.Portal>
        <MenuUI.Content
          className="popup"
          sideOffset={7}
          collisionPadding={12}
          align="end"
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
  title,
  close,
  children,
}: {
  wide?: boolean;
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
          className={wide ? "modal wide" : "modal"}
        >
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Закрыть">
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
export function Shell({
  page,
  account,
  college,
  projects,
  project,
  children,
}: {
  page: Page;
  account: Account;
  college: College;
  projects: Project[];
  project?: Project;
  children: React.ReactNode;
}) {
  const photo = usePhoto(account.id);
  const [mobile, setMobile] = useState(false);
  const [help, setHelp] = useState(false);
  const { choose, collapsed, setCollapsed } = useContext(Selection);
  function nav(key: Page) {
    if (college.role === "student" && key !== "interview") return null;
    const Icon = icons[key];
    const title = key === "programs" ? "Программы" : pages[key];
    return (
      <Link
        key={key}
        href={"/" + key}
        title={title}
        aria-label={title}
        aria-current={page === key ? "page" : undefined}
      >
        <Icon />
        <span>{title}</span>
      </Link>
    );
  }
  const side = (
    <>
      <Link href="/dashboard" className="brand" aria-label="Qadam">
        <svg viewBox="0 0 36 36" width="34" height="34" aria-hidden>
          <path
            fill="#009981"
            fillRule="evenodd"
            d="M17 1a16 16 0 1 0 0 32 16 16 0 1 0 0-32Zm0 8a8 8 0 1 0 0 16 8 8 0 1 0 0-16Z"
          />
          <path d="M17 18h9l10 16H26Z" fill="#006353" />
          <path d="M25 18h4l6 10h-4Z" fill="white" />
        </svg>
        <span>Qadam</span>
      </Link>
      <MenuList
        trigger={
          <button className="college" aria-label="Выбрать колледж">
            <i>
              <GraduationCap />
            </i>
            <span title={college.name}>{college.name}</span>
            <ChevronsUpDown size={15} />
          </button>
        }
      >
        {account.colleges.map((c) => (
          <Option key={c.id} onSelect={() => choose(c.id, "")}>
            {c.name}
            {c.id === college.id && <Check />}
          </Option>
        ))}
      </MenuList>
      <nav aria-label="Навигация">
        {college.role !== "student" && <small>Проект</small>}
        {nav("dashboard")}
        {nav("market")}
        {nav("programs")}
        <small>Инструменты</small>
        {nav("analysis")}
        {nav("curriculum")}
        {nav("interview")}
        {nav("reports")}
      </nav>
      <nav className="mt-auto border-t py-3">
        {nav("settings")}
        <button
          aria-label="Справка"
          onClick={() => {
            setMobile(false);
            setHelp(true);
          }}
        >
          <CircleHelp />
          <span>Справка</span>
        </button>
      </nav>
    </>
  );
  return (
    <div className={collapsed ? "frame folded" : "frame"}>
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
              aria-label="Закрыть"
              className="absolute top-6 right-4"
            >
              <X size={19} />
            </Dialog.Close>
            {side}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="min-w-0">
        <header>
          <Button
            variant="ghost"
            size="icon"
            className="desktop"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Переключить боковую панель"
          >
            <PanelLeft className="size-[18px]" />
          </Button>
          <Button
            className="mobile"
            variant="ghost"
            size="icon"
            aria-label="Меню"
            onClick={() => setMobile(true)}
          >
            <Menu />
          </Button>
          <b className="divider" />
          <div className="crumb">
            <FolderClosed size={16} />
            Проекты
            <ChevronRight size={14} />
          </div>
          <MenuList
            trigger={
              <button
                className="flex min-w-0 items-center gap-2 font-medium"
                aria-label="Выбрать проект"
              >
                <span className="truncate">
                  {project?.title ?? "Выберите проект"}
                </span>
                <ChevronDown size={15} />
              </button>
            }
          >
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
          <div className="grow" />
          {account.demo && (
            <span
              className="demo"
              title="Демонстрационный аккаунт. Синтетические вакансии помечены отдельно"
            >
              Демо<span>режим</span>
            </span>
          )}
          <b className="divider" />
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
                <ChevronDown size={15} />
              </button>
            }
          >
            {college.role !== "student" && (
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
        </header>
        <main className="content">{children}</main>
      </div>
      {help && (
        <Modal title="Работа с проектом" close={() => setHelp(false)}>
          <p>
            Переключайте проекты в верхнем меню. На странице обзора нажмите
            «Добавить», чтобы создать вакансию, программу или проект.
          </p>
          <p>
            Откройте нужную строку таблицы, чтобы посмотреть или изменить
            данные. Управлять проектами можно в настройках.
          </p>
          {account.demo && (
            <p>
              Вымышленные вакансии помечены значком «Демо». Сведения об
              источнике импортированной вакансии доступны в её карточке.
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
