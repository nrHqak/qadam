import { pages, type Page } from "@/lib/ru";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Workspace } from "@/components/workspace";
export function generateStaticParams() {
  return Object.keys(pages).map((section) => ({ section }));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  return Object.hasOwn(pages, section) ? { title: pages[section as Page] } : {};
}
export default async function Section({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!Object.hasOwn(pages, section)) notFound();
  return <Workspace page={section as Page} />;
}
