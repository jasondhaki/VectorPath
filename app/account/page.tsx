import type { Metadata } from "next";
import { AccountPanel } from "@/components/account/account-panel";
import { PublicShell } from "@/components/layout/public-shell";
import { PageHeader } from "@/components/shared/page-header";

export const metadata: Metadata = { title: "Account" };

export default function Page() {
  return (
    <PublicShell>
      <PageHeader title="Account">Optional. An account keeps your profile and plan progress so you can open them on another device. Everything else works without one.</PageHeader>
      <AccountPanel />
    </PublicShell>
  );
}
