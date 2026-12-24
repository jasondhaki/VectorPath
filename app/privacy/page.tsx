import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell } from "@/components/layout/public-shell";
import { BrowserData } from "@/components/privacy/browser-data";
import { linkClass } from "@/components/shared/controls";
import { PageHeader } from "@/components/shared/page-header";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <PublicShell>
      <div className="max-w-3xl">
        <PageHeader title="Privacy">Your CV never leaves your device. Your profile stays there too, unless you create an account to save it.</PageHeader>
        <h2 className="mb-3 text-xl font-semibold">Your data in this browser</h2>
        <BrowserData />
        <div className="mt-10 space-y-8 leading-relaxed text-foreground-secondary [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground">
          <section><h2>Stored in this browser</h2><p>The name, country, study hours, jobs, skills and filters you enter, plus which plan steps you ticked. If you confirm a skill found in your CV, the short quote around it is stored too. All of it sits in this browser’s local storage, unencrypted, until you delete it. On a shared computer, delete it when you finish.</p></section>
          <section><h2>Stored in an account, if you make one</h2><p>Your email, a scrambled form of your password, and the profile and plan progress above, without the CV quotes. Neon, a database provider, keeps them on servers in Singapore, along with the time of each sign-in. Sign-ins pass through this site’s server, so your IP address and browser type are not saved with them. Only you can open your saved profile through this site; the project’s owner can reach the database. Delete the account at any time on the <Link href="/account" className={linkClass}>account page</Link>, and its sign-in and profile are removed. Backups may hold them for a short time after that.</p></section>
          <section><h2>Never stored or sent</h2><p>Your CV file, its full text, and any job description you paste. They are read on your device and are gone when you leave the page. No AI service sees them. Emails, phone numbers, links and address lines are stripped before matching. That removes obvious contact details, but it does not make the text anonymous.</p></section>
          <section><h2>If you use the AI chat</h2><p>Questions you type go through our server to Google’s Gemini service, with the earlier turns of that chat and the role you pick. Your profile, CV and scores are not sent. We use Google’s free tier, so Google may use the text to improve its products, and its reviewers may read it. Please do not type anything private. We strip emails, phone numbers, links and address lines first, but that cannot catch everything. This site does not save the chat. It counts questions per internet address for up to a day, in memory only, to share the free limit fairly. The chat is for adults, and is not offered in the UK, the EEA or Switzerland. The suggested questions are answered on your device.</p></section>
          <section><h2>What the server sees</h2><p>Page and data requests, as with any website. The hosting provider may log technical details such as IP addresses. A role page’s address contains its occupation code, so the host can see which role pages are opened, but not your scores. Job ads are fetched by our server, which sends only a country and a job title. Adzuna and Jobicy learn nothing about you unless you open one of their links.</p></section>
          <section><h2>Demo profiles</h2><p>Kamal, Nusrat, Helen and Arjun are fictional. Their CV quotes were written for this demo.</p></section>
        </div>
      </div>
    </PublicShell>
  );
}
