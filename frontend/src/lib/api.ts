import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;

export type College = {
  id: string;
  name: string;
  region: string;
  role: "admin" | "editor" | "viewer";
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
  city: string;
  experience: "none" | "junior" | "middle" | "senior";
};
export type Program = Entry & { project_id: string; code: string };
export type Catalog = {
  skills: string[];
  modules: { title: string; program_id: string }[];
  links: Record<string, string[]>;
};
export type Entity = Project | Vacancy | Program;
export type Kind = "projects" | "vacancies" | "programs";

async function request<T>(
  path: string,
  method = "GET",
  payload?: object,
): Promise<T> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  const res = await fetch(
    (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1") + path,
    {
      method,
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(payload ? { "Content-Type": "application/json" } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(15000),
    },
  ).catch(() => {
    throw new Error("Нет связи с сервером Qadam");
  });
  if (!res.ok)
    throw new Error(
      (await res.json().catch(() => null))?.detail || "Ошибка сервера",
    );
  return res.status === 204 ? (undefined as T) : res.json();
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
    body: Record<string, string>,
  ) =>
    request<Entity>(
      resource(kind, pid) + (id ? "/" + id : ""),
      id ? "PUT" : "POST",
      body,
    ),
  remove: (kind: Kind, pid: string, id: string) =>
    request<void>(resource(kind, pid) + "/" + id, "DELETE"),
};
function resource(kind: Kind, pid: string) {
  return kind === "projects" ? "/projects" : "/projects/" + pid + "/" + kind;
}
