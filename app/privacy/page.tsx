import type { Metadata } from "next";
import { PublicShell } from "@/components/layout/public-shell";
import { BrowserData } from "@/components/privacy/browser-data";
import { PageHeader } from "@/components/shared/page-header";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <PublicShell>
      <div className="max-w-3xl">
        <PageHeader title="Privacy">Your profile stays on your device. This version has no accounts, no database of users and no AI service reading your text.</PageHeader>
        <h2 className="mb-3 text-xl font-semibold">Your data in this browser</h2>
        <BrowserData />
        <div className="mt-10 space-y-8 leading-relaxed text-foreground-secondary [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground">
          <section><h2>What is stored</h2><p>The name, country, study hours, jobs, skills and filters you enter, plus which plan steps you ticked. If you confirm a skill found in your CV text, the short quote around it is stored too. All of it sits in this browser’s local storage, unencrypted, until you delete it. On a shared computer, delete it when you finish.</p></section>
          <section><h2>What is not stored</h2><p>The full CV text or job description you paste. It is read on your device, and it is gone when you leave the page. Emails, phone numbers, links and address lines are stripped before matching. That removes obvious contact details, but it does not make the text anonymous.</p></section>
          <section><h2>What the server sees</h2><p>Page and data requests, as with any website. The hosting provider may log technical details such as IP addresses. A role page’s address contains its occupation code, so the host can see which role pages are opened, but not your skills or scores.</p></section>
          <section><h2>Demo profiles</h2><p>Kamal, Nusrat, Helen and Arjun are fictional. Their CV quotes were written for this demo.</p></section>
        </div>
      </div>
    </PublicShell>
  );
}
