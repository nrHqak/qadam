"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useState, useEffect } from "react";
import { supabase } from "@/lib/api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { Logo } from "./logo";

export const Selection = createContext<{
  college: string;
  project: string;
  collapsed: boolean;
  setCollapsed: (value: boolean) => void;
  choose: (college: string, project: string) => void;
}>({
  college: "",
  project: "",
  collapsed: false,
  setCollapsed: () => {},
  choose: () => {},
});
export function Providers({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<string | null | undefined>(
    supabase ? undefined : "local",
  );
  useEffect(() => {
    const listener = supabase?.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user.id ?? null);
    });
    return () => listener?.data.subscription.unsubscribe();
  }, []);
  if (user === undefined) return <Loading />;
  if (!user) return <Login />;
  return (
    <SessionScope user={user} key={user}>
      {children}
    </SessionScope>
  );
}
function SessionScope({
  children,
  user,
}: {
  children: React.ReactNode;
  user: string;
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, staleTime: 30000 } },
      }),
  );
  const key = "qadam-selection-" + user;
  const [selection, setSelection] = useState(() => {
    const [college = "", project = ""] = (
      typeof window === "undefined" ? "" : (sessionStorage.getItem(key) ?? "")
    ).split("/");
    return { college, project };
  });
  const [collapsed, setCollapsed] = useState(false);
  return (
    <QueryClientProvider client={client}>
      <Selection.Provider
        value={{
          ...selection,
          collapsed,
          setCollapsed,
          choose: (college, project) => {
            sessionStorage.setItem(key, college + "/" + project);
            setSelection({ college, project });
          },
        }}
      >
        {children}
      </Selection.Provider>
    </QueryClientProvider>
  );
}
export function Loading({ label = "Загрузка…" }: { label?: string }) {
  return (
    <div className="center" role="status">
      <LoaderCircle className="animate-spin text-teal-500" size={18} /> {label}
    </div>
  );
}
function Login() {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <main className="login">
      <section className="login-side">
        <Link href="/" aria-label="Qadam — на главную">
          <Logo tone="light" />
        </Link>
        <p>
          Вакансии региона, дефициты компетенций и практические собеседования в
          одном рабочем пространстве колледжа.
        </p>
      </section>
      <form
        className="login-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setBusy(true);
          try {
            const result = await supabase!.auth.signInWithPassword({
              email: String(form.get("email")),
              password: String(form.get("password")),
            });
            setError(!!result.error);
          } catch {
            setError(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>Вход в Qadam</h1>
        <p className="muted">
          Используйте учётную запись, выданную администратором колледжа.
        </p>
        <label>
          Электронная почта
          <Input type="email" name="email" autoComplete="email" required />
        </label>
        <label>
          Пароль
          <Input
            type="password"
            name="password"
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p role="alert">
            Не удалось войти. Проверьте почту, пароль и подключение к сети.
          </p>
        )}
        <Button disabled={busy}>{busy ? "Вход…" : "Войти"}</Button>
      </form>
    </main>
  );
}
