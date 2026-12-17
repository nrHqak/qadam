import "@fontsource-variable/geologica/full.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: {
    default: "Qadam — от требований рынка к проверяемым навыкам",
    template: "%s · Qadam",
  },
  description:
    "Платформа для колледжей Казахстана: анализ вакансий региона, дефициты компетенций, обновление образовательных программ и практические собеседования на виртуальном стенде.",
};
export const viewport: Viewport = { themeColor: "#163d36" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
