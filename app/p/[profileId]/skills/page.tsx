import type { Metadata } from "next";
import { SkillsView } from "@/components/skills/skills-view";

export const metadata: Metadata = { title: "Skills" };

export default function Page() {
  return <SkillsView />;
}
