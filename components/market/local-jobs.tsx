"use client";

import { Calculator } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { z } from "zod";
import { linkClass, panelClass } from "@/components/shared/controls";
import { formatDate, plural } from "@/components/shared/format";
import { money } from "@/components/shared/money";
import { stateSecondaryActionClass } from "@/components/shared/state-panel";
import { IN_COUNTRY, NO_JOBS } from "@/lib/config/regions";
import type { Country } from "@/lib/domain/match/engine";
import { LocalFeedSchema, type LocalAd, type LocalFeed } from "@/lib/domain/match/jobs";

const Body = z.object({ data: LocalFeedSchema });
const PAGE = 8;
type Covered = Exclude<Country, "BD">;
const SITE: Readonly<Record<Covered, string>> = { IN: "https://www.adzuna.in", GB: "https://www.adzuna.co.uk", US: "https://www.adzuna.com" };
const CURRENCY: Readonly<Record<Covered, string>> = { IN: "INR", GB: "GBP", US: "USD" };
const PROBLEM: Readonly<Record<Exclude<LocalFeed["status"], "ready" | "uncovered">, string>> = {
  off: "Adzuna job ads are switched off on this copy of the site.",
  busy: "Today’s free Adzuna searches are used up, or too many ran at once. Try again later.",
  failed: "Adzuna did not answer. Try again in a moment.",
};

/** Current Adzuna ads for a country or one role. Role pages wait to be asked, which also saves the small free quota. */
export function LocalJobs({ country, role }: { country: Country; role?: { soc: string; title: string } }) {
  if (country === "BD") return <p className="max-w-[68ch] leading-relaxed text-foreground-secondary">{NO_JOBS.BD}</p>;
  return <Listings key={`${country}${role?.soc ?? ""}`} country={country} {...(role && { role })} />;
}

function Listings({ country, role }: { country: Covered; role?: { soc: string; title: string } }) {
  const [asked, setAsked] = useState(role === undefined);
  const [attempt, setAttempt] = useState(0);
  const [feed, setFeed] = useState<LocalFeed | null>(null);
  const [shown, setShown] = useState(PAGE);
  const soc = role?.soc;
  useEffect(() => {
    if (!asked) return;
    let live = true;
    fetch(`/api/listings?country=${country}${soc ? `&soc=${soc}` : ""}`)
      .then(async (r) => Body.parse(await r.json()).data)
      .catch((): LocalFeed => ({ status: "failed" }))
      .then((f) => { if (live) setFeed(f); });
    return () => { live = false; };
  }, [asked, attempt, country, soc]);

  if (!asked) return <button type="button" onClick={() => setAsked(true)} className={stateSecondaryActionClass}>Look for jobs in {IN_COUNTRY[country]}</button>;
  if (!feed) return <p role="status" className="text-sm text-muted-foreground">Searching Adzuna</p>;
  if (feed.status !== "ready") {
    return (
      <div role="status">
        <p className="max-w-[68ch] text-foreground-secondary">{feed.status === "uncovered" ? NO_JOBS[country] : PROBLEM[feed.status]}</p>
        {feed.status === "failed" && <button type="button" onClick={() => { setFeed(null); setAttempt(attempt + 1); }} className={`${stateSecondaryActionClass} mt-4`}>Search again</button>}
      </div>
    );
  }
  const { ads } = feed;
  return (
    <>
      <p role="status" className="max-w-[68ch] leading-relaxed text-foreground-secondary">
        {role
          ? ads.length > 0 ? `Recent ads in ${IN_COUNTRY[country]} with a matching job title.` : `No recent ad in ${IN_COUNTRY[country]} came back with a matching job title. Employers may use other names for this work, so it does not mean there are no jobs.`
          : `The newest ads in ${IN_COUNTRY[country]}, across all kinds of work.`}
        {" "}This is a sample, not every job. Ads never change a score.
      </p>
      {ads.length > 0 && (
        <ul className={`${panelClass} mt-4 divide-y divide-border`}>
          {ads.slice(0, shown).map((ad) => <Ad key={ad.id} ad={ad} country={country} />)}
        </ul>
      )}
      {ads.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className={`${stateSecondaryActionClass} mt-4`}>Show {plural(Math.min(PAGE, ads.length - shown), "more ad", "more ads")}</button>}
      <p className="mt-4 max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
        Total job counts and average salaries need a commercial Adzuna licence, so they are not shown. Adzuna does not say whether advertised pay is by the hour, month or year, so check the ad.
        {role && <> <Link href={`/market/${country}#adzuna`} className={linkClass}>See the newest ads for {IN_COUNTRY[country]}</Link></>}
      </p>
    </>
  );
}

function Ad({ ad, country }: { ad: LocalAd; country: Covered }) {
  const amount = ad.pay && `${money(ad.pay.min, CURRENCY[country])}${ad.pay.max ? ` to ${money(ad.pay.max, CURRENCY[country])}` : ""}`;
  return (
    <li className="px-4 py-3">
      <a href={ad.url} target="_blank" rel="noopener" className={linkClass}>{ad.title}</a>
      <p className="mt-1 flex flex-wrap gap-x-5 text-sm text-foreground-secondary">
        {ad.company && <span>{ad.company}</span>}{ad.place && <span>{ad.place}</span>}{ad.pay && !ad.pay.estimated && <span>Advertised pay {amount}</span>}<span className="text-muted-foreground">{formatDate(ad.posted)}</span>
      </p>
      {/* Label sizes, links and hover text are set by Adzuna's terms. */}
      <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <a href={SITE[country]} target="_blank" rel="noopener" className="inline-flex min-h-7 min-w-[7.5rem] items-center justify-center rounded-md border border-line-strong bg-raised font-medium underline underline-offset-4 hover:text-primary">Adzuna</a>
        {ad.pay?.estimated && (
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="text-foreground-secondary">Estimated {amount} a year</span>
            <a href="https://www.adzuna.co.uk/jobs/salary-predictor.html" title="Salary estimate powered by Adzuna Jobsworth" target="_blank" rel="noopener" className="inline-flex min-h-6 items-center gap-1.5 underline underline-offset-4 hover:text-primary"><Calculator aria-hidden className="size-5" />Adzuna Jobsworth</a>
          </span>
        )}
      </p>
    </li>
  );
}
