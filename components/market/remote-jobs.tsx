"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { z } from "zod";
import { linkClass, panelClass } from "@/components/shared/controls";
import { formatDate, plural } from "@/components/shared/format";
import { stateSecondaryActionClass } from "@/components/shared/state-panel";
import { loadTitles } from "@/components/skills/pickers";
import { IN_COUNTRY } from "@/lib/config/regions";
import type { Country } from "@/lib/domain/match/engine";
import { adsForRole, JobFeedSchema, type JobAd, type JobFeed } from "@/lib/domain/match/jobs";

const Body = z.object({ data: JobFeedSchema });
const PAGE = 8;

const money = (n: number, currency: string) => {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${n.toLocaleString("en-GB")} ${currency}`;
  }
};
const pay = ({ min, max, currency, period }: NonNullable<JobAd["pay"]>) => `${money(min, currency)}${max && max > min ? ` to ${money(max, currency)}` : ""}, ${period}`;

/** Current remote ads for a country, or only those whose title fits one role. Role pages wait to be asked, so demo profiles never depend on a live feed. */
export function RemoteJobs({ country, role }: { country: Country; role?: { soc: string; title: string } }) {
  const [feed, setFeed] = useState<{ country: Country; feed: JobFeed; titles: Readonly<Record<string, readonly string[]>> } | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [asked, setAsked] = useState(role === undefined);
  const soc = role?.soc;
  useEffect(() => {
    if (!asked) return;
    let live = true;
    Promise.all([fetch(`/api/jobs?country=${country}`).then(async (r) => Body.parse(await r.json()).data), soc ? loadTitles() : {}])
      .then(([f, titles]) => { if (live) setFeed({ country, feed: f, titles }); })
      .catch(() => { if (live) setFeed({ country, feed: { status: "failed" }, titles: {} }); });
    return () => { live = false; };
  }, [asked, country, soc]);

  if (!asked) return <button type="button" onClick={() => setAsked(true)} className={stateSecondaryActionClass}>Look for current remote ads</button>;
  if (!feed || feed.country !== country) return <p role="status" className="text-sm text-muted-foreground">Loading current job ads</p>;
  if (feed.feed.status === "off") return <p className="text-foreground-secondary">Live job ads are switched off on this copy of the site.</p>;
  if (feed.feed.status === "failed") return <p className="text-foreground-secondary">The job feed did not answer. Reload the page to try again.</p>;
  const all = feed.feed.ads;
  const ads = role ? adsForRole(all, [role.title, ...(feed.titles[role.soc] ?? [])]) : all;
  const source = <a href="https://jobicy.com" target="_blank" rel="noopener" className={linkClass}>Jobicy</a>;
  return (
    <>
      <p className="max-w-[68ch] text-foreground-secondary">
        {role
          ? ads.length > 0 ? <>{plural(ads.length, "current remote ad")} on {source} with a matching title, open to people in {IN_COUNTRY[country]}.</>
            : <>None of the {all.length} current remote ads on {source} for {IN_COUNTRY[country]} has this job title. Most jobs are never advertised as remote, so this says little about demand.</>
          : <>{plural(all.length, "current remote ad")} on {source} that people in {IN_COUNTRY[country]} can apply for. This is a small sample of remote work, not the whole job market.</>}
        {" "}Ads never change a score.
      </p>
      {ads.length > 0 && (
        <ul className={`${panelClass} mt-4 divide-y divide-border`}>
          {ads.slice(0, shown).map((ad) => (
            <li key={ad.id} className="px-4 py-3">
              <a href={ad.url} target="_blank" rel="noopener" className={linkClass}>{ad.title}</a>
              <p className="mt-1 flex flex-wrap gap-x-5 text-sm text-foreground-secondary">
                <span>{ad.company}</span><span>Open to {ad.openTo}</span>{ad.pay && <span>{pay(ad.pay)}</span>}<span className="text-muted-foreground">{formatDate(ad.posted)}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {ads.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className={`${stateSecondaryActionClass} mt-4`}>Show more ads</button>}
      {role && <p className="mt-4 text-sm"><Link href={`/market/${country}#jobs`} className={linkClass}>See every remote ad for {IN_COUNTRY[country]}</Link></p>}
    </>
  );
}
