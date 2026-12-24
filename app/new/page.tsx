import type { Metadata } from "next";
import { PublicShell } from "@/components/layout/public-shell";
import { PageHeader } from "@/components/shared/page-header";
import { NewProfile } from "@/components/upload/new-profile";

export const metadata: Metadata = { title: "Enter your skills" };

export default function Page() {
  return (
    <PublicShell cta={false}>
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Enter your skills">A past job or a few skills is enough to start. Everything you enter stays in this browser: there is no account and nothing is uploaded.</PageHeader>
        <NewProfile />
      </div>
    </PublicShell>
  );
}
