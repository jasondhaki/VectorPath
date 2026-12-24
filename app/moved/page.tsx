import type { Metadata } from "next";
import { MoveProfile } from "@/components/workspace/move-profile";

export const metadata: Metadata = { title: "New address", robots: { index: false } };

export default function Page() {
  return <main id="main" className="mx-auto max-w-2xl px-4 py-16"><MoveProfile /></main>;
}
