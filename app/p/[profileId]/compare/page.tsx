import type { Metadata } from "next";
import { CompareView } from "@/components/gap/compare-view";

export const metadata: Metadata = { title: "Compare a job" };

export default function Page() {
  return <CompareView />;
}
