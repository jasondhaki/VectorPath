import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlanView } from "@/components/plan/plan-view";
import { ROLE_TITLES } from "@/lib/services/demo";

interface Props { params: Promise<{ soc: string }> }

// 910 roles per profile: rendered on first visit, then cached.
export const generateStaticParams = () => [];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const title = ROLE_TITLES[(await params).soc];
  // Also checked below. The status stays 200 because the profile shell has already rendered; Next adds noindex.
  if (!title) notFound();
  return { title: `Plan for ${title}` };
}

export default async function Page({ params }: Props) {
  const { soc } = await params;
  if (!Object.hasOwn(ROLE_TITLES, soc)) notFound();
  return <PlanView soc={soc} />;
}
