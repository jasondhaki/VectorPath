import type { Metadata } from "next";
import { Suspense } from "react";
import { PathsView } from "@/components/paths/paths-view";

export const metadata: Metadata = { title: "Career paths" };

export default function Page() {
  return <Suspense><PathsView /></Suspense>;
}
