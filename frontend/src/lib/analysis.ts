import { request } from "./api";
import { useQuery } from "@tanstack/react-query";

export type Params = {
  program_id: string | null;
  demo: boolean;
  complete: boolean;
  sources: string[];
  profession: string;
  region: string;
  qualification: string;
  experience: string;
  published_from: string | null;
  published_to: string | null;
};
type Metrics = {
  alignment: number | null;
  known: number;
  skills: number;
  vacancies: number;
  gaps: number | null;
  unknown_share: number | null;
  small_sample: boolean;
};
export type Run = {
  id: string;
  created_at: string;
  parameters: Params;
  program_title: string | null;
  provider: string;
  model: string;
  embedding_model: string | null;
  methodology: string;
  prompt_version: string;
  status: string;
  progress: number;
  stage: string;
  is_stale: boolean;
  error: string | null;
  metrics: Metrics;
};
export type Skill = {
  id: string;
  name: string;
  category: string;
  count: number;
  demand: number;
  coverage: number | null;
  gap: number | null;
};
type Quote = {
  location: string;
  original: boolean;
  role: string;
  quote: string;
  fragment_id: string;
};
type Evidence = { quotes: Quote[]; skill: string };
export type Match = {
  id: string;
  result_id: string;
  module_id: string | null;
  market_evidence: Evidence & {
    title: string;
    employer: string;
    source_url: string | null;
  };
  curriculum_evidence:
    (Evidence & { module_name: string; outcome_id: string | null }) | null;
  explanation: string;
  requires_confirmation: boolean;
  review_status: string;
  coverage_level: number | null;
  similarity_score: number | null;
  comment: string | null;
};
type Notice = {
  name: string;
  title?: string;
  module_name?: string;
  source_url?: string;
  quote?: string;
  category?: string;
  requirement_type?: string;
  reason?: string;
};
type Diagnostics = {
  modules: { module_id: string; module_name: string }[];
  unverified: Notice[];
  other: Notice[];
  duplicates: {
    first: string;
    second: string;
    similarity: number;
    first_quote: string;
    second_quote: string;
    status: string;
  }[];
  aliases?: Record<string, string>;
  usage: { requests: number; cache_hits: number; tokens: number };
  complete: boolean;
};
export function historyPath(pid: string) {
  return "/projects/" + pid + "/analyses";
}
export function active(r: Run) {
  return ["queued", "running"].includes(r.status);
}
export function useHistory(pid: string) {
  return useQuery({
    queryKey: ["analyses", pid],
    queryFn: () => request<Run[]>(historyPath(pid)),
    refetchInterval: (q) => (q.state.data?.some(active) ? 1000 : false),
    refetchOnMount: "always",
  });
}
export function useResults(pid: string, id: string) {
  return useQuery({
    queryKey: ["results", pid, id],
    queryFn: async () => {
      const [detail, rows, matches] = await Promise.all([
        request<Run & { diagnostics: Diagnostics }>(
          historyPath(pid) + "/" + id,
        ),
        request<Skill[]>("/analyses/" + id + "/skills"),
        request<Match[]>("/analyses/" + id + "/matches"),
      ]);
      return { detail, rows, matches };
    },
    enabled: !!id,
  });
}
export const metric = (value: number | null) =>
  value == null ? "—" : Number(value.toFixed(1)).toLocaleString("ru-RU") + "%";
export const pct = (value: number | null) =>
  value == null ? "—" : metric(value * 100);
export const score = (value: number | null) =>
  value == null ? "—" : (value * 100).toFixed(1).replace(".", ",");
export const stamp = (r: Run) =>
  new Date(r.created_at).toLocaleString("ru-RU", {
    timeZone: "Asia/Atyrau",
    dateStyle: "short",
    timeStyle: "short",
  });
export const scope = (r: Run) =>
  (r.parameters.demo ? "Демо" : "Рынок") +
  " · " +
  (r.program_title ?? "Только вакансии");
