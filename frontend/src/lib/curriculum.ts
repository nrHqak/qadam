import type { Structure } from "./api";
import type { Match } from "./analysis";
export const path = (pid: string) => "/projects/" + pid + "/curriculum";
export const kinds = {
  practice: "Практическая работа",
  topic: "Дополнение темы",
  outcome: "Новый результат обучения",
  criteria: "Критерии оценивания",
  hours: "Перераспределение часов",
  new_module: "Новый модуль",
};
export type Kind = keyof typeof kinds;
export const categories = {
  theory: "Теория",
  practice: "Практика",
  assessment: "Аттестация",
};
export type Category = keyof typeof categories;
export const keys = Object.keys(categories) as Category[];
export const states: Record<string, string> = {
  draft: "Черновик",
  pending_review: "На согласовании",
  approved: "Утверждено",
  rejected: "Отклонено",
  changes_requested: "На доработке",
  superseded: "Заменено",
  edit: "Редактирование",
  comment: "Комментарий",
};
export type Gap = {
  result_id: string;
  run_id: string;
  skill_id: string;
  program_id: string;
  program_title: string;
  qualification: string | null;
  demo: boolean;
  created: string;
  count: number;
  sample: number;
  name: string;
  coverage: number;
  demand: number;
  gap: number;
  reason: string;
  kind: Kind;
  preferred_module: string | null;
  preferred_outcome: string | null;
  market: Match["market_evidence"][];
  curriculum: NonNullable<Match["curriculum_evidence"]>[];
};
export type Summary = {
  id: string;
  name: string;
  status: string;
  conflict: boolean;
  revision: number;
  module: string;
  program_id: string;
  skill_id: string;
  version_id: string;
  approved_version_id: string | null;
  updated_at: string;
};
export type Version = {
  id: string;
  title: string;
  number: number;
  program_id: string;
  created_at: string;
};
export type Snapshot = {
  snapshot: Structure;
  allocations: Record<string, Topic[]>;
  number: number;
  assignments: {
    scenario_title: string;
    scenario_description: string;
    learning_objectives: string[];
    simulation_template_id: string | null;
  }[];
};
export type Workspace = {
  candidates: Gap[];
  versions: Version[];
  changes: Summary[];
};
export type Topic = {
  title: string;
  category: Category;
  before: number;
  after: number;
  minimum: number | null;
  max_cut: number | null;
  priority: number;
  mandatory: boolean;
  protected: boolean;
};
export type Content = {
  topic: string;
  outcome: string;
  theory: string;
  practice_plan: string;
  equipment: string[];
  assignment: string;
  criteria: string;
  actions: string[];
  rubric: { label: string; points: number }[];
  rationale: string;
  theory_hours: number;
  practice_hours: number;
  assessment_hours: number;
};
export type Plan = {
  kind: Kind;
  content: Content;
  priority: number;
  budget: number | null;
  practice_cap: number | null;
  topics: Topic[];
  qualification: string | null;
  qualified: boolean;
  equipped: boolean;
  outcome_id: string | null;
};
export type Forecast = {
  baseline: number;
  projected: number;
  closed: number;
  level: number;
  skills: { name: string; coverage: number | null; projected: number | null }[];
  errors: string[];
  hours: {
    before: Record<Category, number>;
    after: Record<Category, number>;
    remaining: Record<Category, number>;
  };
  fields: {
    description?: string;
    practical_tasks?: string;
    assessment_criteria?: string;
    theory?: string;
  };
};
export type Saved = { revision: number; proposal: Plan; simulation: Forecast };
export type Detail = Saved & {
  id: string;
  version_id: string;
  approved_version_id: string | null;
  author_id: string;
  status: string;
  basis: Gap & {
    module_id: string;
    module_title: string;
    mode: string;
    model: string;
    available_equipment: string[];
    module_quotes: { location: string; quote: string }[];
  };
  history: { user: string; action: string; at: string; comment: string }[];
};
export const when = (value: string) =>
  new Date(value).toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Atyrau",
  });
