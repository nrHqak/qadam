import type { Metadata } from "next";
import { Providers } from "@/components/providers";

export const metadata: Metadata = { title: "Рабочее пространство" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Providers>{children}</Providers>;
}
