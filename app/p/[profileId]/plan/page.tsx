import type { Metadata } from "next";
import { PlanChooser } from "@/components/plan/plan-view";

export const metadata: Metadata = { title: "Learning plans" };

export default function Page() {
  return <PlanChooser />;
}
