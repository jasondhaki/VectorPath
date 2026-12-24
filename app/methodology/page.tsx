import type { Metadata } from "next";
import { PublicShell } from "@/components/layout/public-shell";
import { formatDate } from "@/components/shared/format";
import { NotConnected } from "@/components/shared/not-connected";
import { PageHeader } from "@/components/shared/page-header";
import { MACRO, ROLE_TITLES } from "@/lib/services/demo";

export const metadata: Metadata = { title: "Methodology" };

export default function Page() {
  return (
    <PublicShell>
      <div className="max-w-3xl">
        <PageHeader title="How the scores work">Fixed formulas do the scoring, in your browser. No AI model writes a score, a fact or a recommendation. Only the AI chat page uses one, and it says so.</PageHeader>
        <div className="space-y-10 leading-relaxed text-foreground-secondary [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_p+p]:mt-3">
          <section>
            <h2>Opportunity</h2>
            <p>Each role gets a score out of 100 built from three parts. Fit counts for half, and Reach and Demand for a quarter each. They are multiplied, so a very weak part pulls the whole score down.</p>
            <p className="rounded-lg border border-border bg-card p-4 font-medium text-foreground">Opportunity = 100 × Fit<sup>0.5</sup> × Reach<sup>0.25</sup> × Demand<sup>0.25</sup></p>
            <p>The score sorts roles against each other. It is not the chance of being hired.</p>
          </section>
          <section>
            <h2>Fit</h2>
            <p>How much of what the role asks for is already covered. Requirements come from O*NET’s ratings of importance and level for skills and knowledge, plus the tools it marks as in demand. More important requirements count for more.</p>
            <p>A past job suggests the typical skill levels of that job, scaled down below two years. Anything you set yourself replaces the suggestion, even when it is lower.</p>
          </section>
          <section>
            <h2>Reach</h2>
            <p>How far away the role is: weeks of study for every gap at your weekly hours, with a penalty when the role usually needs more preparation than your past jobs did. Hours are planning defaults: 20 for a tool, 30 for a knowledge area, 15 for other skills, less whatever you already know.</p>
          </section>
          <section>
            <h2>Demand</h2>
            <p>How the role’s sector has been growing in the chosen country, from World Bank figures, with a growth forecast where one exists. It covers four broad sectors, so it says little about one specific job. Vacancy counts and salaries are not part of it. The ads shown on role and market pages come from Adzuna and Jobicy, and they never change a score. Salaries marked “Adzuna Jobsworth” are Adzuna’s own estimates, not the employer’s figure.</p>
          </section>
          <section>
            <h2>Filters</h2>
            <p>By default the list leaves out roles that need less preparation than your past jobs, and roles that use under half of your skills. Without these, simple jobs you are overqualified for would top the list. Filters only hide roles. You can turn them off.</p>
          </section>
          <section>
            <h2>Questions and advice</h2>
            <p>The answers on each role page come from running the same formula again with one thing changed, such as a gap closed or a longer study week. They are arithmetic, not a chatbot.</p>
            <p>The AI chat page is separate. Google’s Gemini model writes those answers, about jobs and skills in general. It never sees a profile or a score, and nothing it writes changes one.</p>
          </section>
          <section>
            <h2>Career paths</h2>
            <p>Routes link jobs that O*NET lists as related, with up to three moves and two years of study. Cheaper routes, in weeks of study plus a small cost per move, come first. They are modelled from skills, not from where people really moved.</p>
          </section>
          <section>
            <h2>Accuracy benchmark</h2>
            <p className="mb-4">How well the ranking and the CV reading work, measured on test CVs and set against a plain keyword search.</p>
            <NotConnected status="Not evaluated yet" rows={[["Role ranking", "Whether relevant roles come near the top"], ["Skills found in CVs", "How many are right, and how many are missed"], ["Compared with keyword search", "The same test CVs, ranked by matching words"]]}>
              This needs test CVs labelled by someone who did not build the scoring. Results will appear here, good or bad.
            </NotConnected>
          </section>
          <section>
            <h2>Known limits</h2>
            <ul className="list-disc space-y-2 pl-5 marker:text-primary">
              <li>O*NET describes jobs in the United States. The same title can mean different work elsewhere.</li>
              <li>Levels guessed from a past job can be generous, which makes some gaps look smaller than they are.</li>
              <li>Licences, degrees, visas and local hiring rules are not scored.</li>
              <li>Text matching finds skills by name. It misses skills described in other words.</li>
              <li>Ranking quality has not been evaluated yet, so no accuracy figure is given.</li>
            </ul>
          </section>
          <section>
            <h2>Data used</h2>
            <p>O*NET 31.0, with ratings for {Object.keys(ROLE_TITLES).length} occupations. World Bank World Development Indicators, updated {formatDate(MACRO.wdiVintage)}, and Global Economic Prospects, {formatDate(MACRO.gepVintage)}, both recorded {formatDate(MACRO.recordedOn)}. The sector for each job family and the list of green roles are VectorPath’s own groupings.</p>
          </section>
        </div>
      </div>
    </PublicShell>
  );
}
