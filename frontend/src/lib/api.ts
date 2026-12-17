import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;

export type College = {
  id: string;
  name: string;
  region: string;
  role: "admin" | "editor" | "viewer" | "student";
};
export type Account = {
  id: string;
  name: string;
  colleges: College[];
  demo: boolean;
};
type Entry = {
  id: string;
  title: string;
  description: string;
  created_at: string;
  updated_at: string;
};
export type Project = Entry & { college_id: string };
export type Vacancy = Entry & {
  project_id: string;
  employer: string;
  qualification: string | null;
  city: string | null;
  region: string | null;
  source: string;
  source_url: string | null;
  external_id: string | null;
  raw_text: string | null;
  requirements: string | null;
  responsibilities: string | null;
  published_at: string | null;
  imported_at: string | null;
  is_demo: boolean;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  experience: "none" | "junior" | "middle" | "senior" | null;
};
export type Program = Entry & {
  project_id: string;
  code: string | null;
  source_document_id: string | null;
  qualification: string | null;
  total_hours: number | null;
};
export type Catalog = {
  documents: number;
  outcomes: number;
  pending: number;
  skills: string[];
  modules: { title: string; program_id: string }[];
  links: Record<string, string[]>;
};
export type Entity = Project | Vacancy | Program;
export type Kind = "projects" | "vacancies" | "programs";

export async function request<T>(
  path: string,
  method = "GET",
  payload?: object,
  binary = false,
): Promise<T> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  const res = await fetch(
    (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1") + path,
    {
      method,
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(payload && !(payload instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
      },
      body:
        payload instanceof FormData
          ? payload
          : payload
            ? JSON.stringify(payload)
            : undefined,
      signal: AbortSignal.timeout(60000),
    },
  ).catch(() => {
    throw new Error("Нет связи с сервером Qadam");
  });
  if (!res.ok)
    throw new Error(
      (await res.json().catch(() => null))?.detail || "Ошибка сервера",
    );
  if (binary) return (await res.blob()) as T;
  return res.status === 204 ? (undefined as T) : res.json();
}
export type Outcome = {
  id?: string;
  code?: string | null;
  description: string;
  practical_tasks?: string | null;
  assessment_criteria?: string | null;
  evidence_fragment_id?: string | null;
};
export type Hours = {
  total_hours?: number | null;
  practice_hours?: number | null;
  assessment_hours?: number | null;
  theory_hours?: number | null;
};
export type Unit = Hours & {
  id?: string;
  code?: string | null;
  title: string;
  description?: string | null;
  evidence_fragment_id?: string | null;
  outcomes: Outcome[];
};
export type Structure = {
  title: string;
  qualification?: string | null;
  total_hours?: number | null;
  code?: string | null;
  description?: string;
  modules: Unit[];
  version?: string | null;
};
export type Fragment = {
  id: string;
  page: number | null;
  position: number;
  text: string;
  kind: string;
  cells: string[][] | null;
};
export type ImportRow = {
  number: number;
  state: string;
  error?: string;
  data?: Vacancy;
  target?: string;
};
export type Batch = {
  id: string;
  document_id: string | null;
  name: string;
  kind: string;
  status: string;
  report: Record<string, number>;
  created_at: string;
  message: string | null;
  payload: { rows?: ImportRow[]; program?: Structure; program_id?: string };
};
export type Summary = Omit<Batch, "payload">;
export function pipeline(pid: string) {
  const path = "/projects/" + pid;
  return {
    history: () => request<Summary[]>(path + "/imports"),
    details: (id: string) => request<Batch>(path + "/imports/" + id),
    upload: (route: string, data: FormData | { url: string }) =>
      request<Batch>(path + route, "POST", data),
    original: (id: string) =>
      request<Blob>(
        path + "/documents/" + id + "/original",
        "GET",
        undefined,
        true,
      ),
    document: (id: string) =>
      request<{ fragments: Fragment[] }>(path + "/documents/" + id),
    confirm: (
      id: string,
      body: { program?: Structure; decisions?: Record<number, string> },
    ) => request<Batch>(path + "/imports/" + id + "/confirm", "POST", body),
    structure: (id: string) =>
      request<Structure>(path + "/programs/" + id + "/modules"),
    save: (id: string, body: Structure) =>
      request<Structure>(path + "/programs/" + id + "/modules", "PUT", body),
  };
}
export const api = {
  me: () => request<Account>("/me"),
  projects: () => request<Project[]>("/projects"),
  vacancies: (id: string) =>
    request<Vacancy[]>("/projects/" + id + "/vacancies"),
  programs: (id: string) => request<Program[]>("/projects/" + id + "/programs"),
  catalog: (id: string) => request<Catalog>("/projects/" + id + "/catalog"),
  save: (
    kind: Kind,
    pid: string,
    id: string | undefined,
    body: Record<string, string | null>,
    similar = false,
  ) =>
    request<Entity>(
      resource(kind, pid) +
        (id ? "/" + id : similar ? "?confirm_similar=true" : ""),
      id ? "PUT" : "POST",
      body,
    ),
  remove: (kind: Kind, pid: string, id: string) =>
    request<void>(resource(kind, pid) + "/" + id, "DELETE"),
};
function resource(kind: Kind, pid: string) {
  return kind === "projects" ? "/projects" : "/projects/" + pid + "/" + kind;
}
