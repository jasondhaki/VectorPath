import { notFound } from "next/navigation";
import { preload } from "react-dom";
import type { ReactNode } from "react";
import { BROWSER_PROFILE_ID } from "@/lib/config/site";
import { WorkspaceProvider } from "@/components/workspace/workspace";
import { findPersona, MACRO, PERSONAS } from "@/lib/services/demo";

// Demo profiles plus one shell for the visitor's own profile, whose data stays in their browser.
export const generateStaticParams = () => [...PERSONAS.map((p) => ({ profileId: p.id })), { profileId: BROWSER_PROFILE_ID }];

export default async function ProfileLayout({ children, params }: { children: ReactNode; params: Promise<{ profileId: string }> }) {
  const { profileId } = await params;
  const demo = findPersona(profileId);
  if (!demo && profileId !== BROWSER_PROFILE_ID) notFound();
  preload("/reference/core.json", { as: "fetch", crossOrigin: "anonymous" });
  return <WorkspaceProvider key={profileId} profileId={profileId} demo={demo} macro={MACRO}>{children}</WorkspaceProvider>;
}
