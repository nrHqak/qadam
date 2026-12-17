export const phases = {
  introduction: "Условия задачи",
  hypothesis: "Гипотеза",
  investigation: "Исследование",
  follow_up: "Разбор наблюдений",
  diagnosis: "Диагноз",
  transfer: "Новая ситуация",
  completed: "Завершено",
};
export const zones = {
  sensor: "Формирование сигнала B1",
  link: "Передача сигнала или вход ПЛК",
  drive: "Исполнительный участок",
};
export const criteria = {
  measurements: "Измерения",
  diagnosis: "Локализация",
  reasoning: "Аргументация",
  transfer: "Новая ситуация",
};
export type Context = {
  title: string;
  skill: string;
  level: "basic" | "advanced";
  program: string | null;
  module: string | null;
  template: string | null;
  task: string;
  objectives: string[];
  criteria: string[];
  version: number | null;
  demo: boolean;
  sources: {
    id: string;
    title: string;
    employer: string | null;
    url: string | null;
    quote: string;
    fragment_id: string;
  }[];
};
export type Assignment = {
  id: string;
  context: Context;
  mine: boolean;
  student: string;
  sessions: { id: string; status: string; created_at: string }[];
};
export type Options = {
  students: { id: string; name: string }[];
  tasks: { version_id: string; index: number; context: Context }[];
  demo: boolean;
};
export type Observation = {
  id: string;
  position: number;
  action: string;
  component: string;
  state_version: number;
  result: { text: string; value?: number };
};
export type Message = {
  id: string;
  position: number;
  sender: string;
  phase: keyof typeof phases;
  zone?: keyof typeof zones;
  mode?: "local" | "llm";
  message?: string;
  text?: string;
  hint_level?: number;
  event_ids?: string[];
  referenced_event_ids?: string[];
};
export type Attempt = {
  id: string;
  project_id: string;
  assignment_id: string;
  phase: keyof typeof phases;
  context: Context;
  revision: number;
  events: Observation[];
  messages: Message[];
  template_version: number | null;
};
export type Report = {
  reviewed: boolean;
  score: number;
  assessed_max: number;
  solution: string | null;
  missing: string[];
  errors: string[];
  recommendations: string[];
  independence: string;
  hint_ids: string[];
  criteria: Record<
    keyof typeof criteria,
    {
      points: number | null;
      maximum: number;
      note: string;
      quote?: string;
      event_ids?: string[];
      message_ids?: string[];
      mode?: string;
    }
  >;
};
