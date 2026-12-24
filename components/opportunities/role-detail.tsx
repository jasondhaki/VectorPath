"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { z } from "zod";
import { GapMatrix } from "@/components/gap/gap-matrix";
import { linkClass, panelClass } from "@/components/shared/controls";
import { FactorStrip, Score } from "@/components/shared/factor-strip";
import { formatDate, formatHours, formatWeeks, plural, zoneText } from "@/components/shared/format";
import { UnavailableState } from "@/components/shared/no-data-state";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { useWorkspace } from "@/components/workspace/workspace";
import { IN_COUNTRY, NO_FORECAST } from "@/lib/config/regions";
import type { RoleMatch } from "@/lib/domain/match/engine";
import { LocalJobs } from "@/components/market/local-jobs";
import { OutlookPanel } from "@/components/outlook/outlook-panel";
import { RemoteJobs } from "@/components/market/remote-jobs";
import { RoleAdvice } from "./role-advice";
import { GreenMark } from "./role-row";

const FactsSchema = z.record(z.string(), z.object({ description: z.string(), tasks: z.array(z.string()), education: z.array(z.object({ label: z.string(), percent: z.number() })) }));
type Facts = z.infer<typeof FactsSchema>[string];

function useFacts(soc: string): Facts | "loading" | "failed" {
  const [state, setState] = useState<{ soc: string; facts: Facts | "failed" } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/reference/roles/${soc.slice(0, 2)}.json`)
      .then((r) => r.json())
      .then((j: unknown) => { const facts = FactsSchema.parse(j)[soc]; if (live) setState({ soc, facts: facts ?? "failed" }); })
      .catch(() => { if (live) setState({ soc, facts: "failed" }); });
    return () => { live = false; };
  }, [soc]);
  return state?.soc === soc ? state.facts : "loading";
}

/** Deterministic explanation built only from the computed breakdown. */
function explain(m: RoleMatch, name: (id: string) => string): string[] {
  const { coverages } = m.result.fit;
  const weight = new Map(m.role.requirements.map((r) => [r.id, r.weight]));
  const top = (state: (s: string) => boolean) => coverages.filter((c) => state(c.state)).sort((a, b) => (weight.get(b.requirementId) ?? 0) - (weight.get(a.requirementId) ?? 0)).slice(0, 3).map((c) => name(c.requirementId));
  const list = (xs: string[]) => new Intl.ListFormat("en-GB").format(xs);
  const have = top((s) => s === "have");
  const gaps = m.workload.items.slice().sort((a, b) => b.priority - a.priority).slice(0, 3).map((i) => name(i.requirementId));
  const out: string[] = [];
  if (have.length > 0) out.push(`The strongest overlap is ${list(have)}.`);
  out.push(gaps.length > 0 ? `The gaps that matter most are ${list(gaps)}.` : "No gap was found in the requirements O*NET rates for this role.");
  if (m.result.reach.zoneGap) out.push(`It usually asks for more preparation than the jobs held so far (${zoneText(m.role.zone).toLowerCase()}), which lowers Reach.`);
  if (!m.result.reach.zoneKnown) out.push("With no past job listed, the preparation gap is unknown and is not counted.");
  return out;
}

export function RoleDetail({ soc }: { soc: string }) {
  const { ctx, set, profile } = useWorkspace();
  const facts = useFacts(soc);
  const match = set.matches.get(soc);
  const title = ctx.ref.roles.get(soc)?.title ?? "Role";
  const base = `/p/${profile.id}`;
  if (!match) {
    return <UnavailableState headingLevel={1} title={`${title} cannot be scored`} reason="O*NET has no usable requirement ratings for this role, so a score would be a guess." action={<Link href={`${base}/roles`} className={stateActionClass}>See scored roles</Link>} />;
  }
  const { role, result, workload } = match;
  const { demand } = result;
  const name = (id: string) => ctx.ref.skills.get(id)?.name ?? id;
  const series = ctx.macro.sectors[role.sector][profile.country].filter((y) => demand.sectorYears.includes(y.year));
  const forecast = ctx.macro.forecast[profile.country].find((f) => f.year === Number(ctx.macro.recordedOn.slice(0, 4)) + 1);
  return (
    <article className="space-y-12">
      <header>
        <Link href={`${base}/roles`} className="inline-flex min-h-11 items-center text-sm text-foreground-secondary underline underline-offset-4 hover:text-foreground">All opportunities</Link>
        <h1 className="mt-1 text-balance text-3xl font-semibold tracking-tight md:text-4xl">{role.title}</h1>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-foreground-secondary"><span>{zoneText(role.zone)}</span>{role.green && <GreenMark />}</p>
        {facts !== "loading" && facts !== "failed" && <p className="mt-4 max-w-[68ch] leading-relaxed text-foreground-secondary">{facts.description}</p>}
      </header>

      <section aria-labelledby="why" className={`${panelClass} grid gap-6 p-5 md:grid-cols-[auto_minmax(0,1fr)] md:gap-10 md:p-6`}>
        <div>
          <p className="text-sm text-muted-foreground">Opportunity</p>
          <Score value={result.opportunity} large />
        </div>
        <div className="space-y-5">
          <FactorStrip result={result} large />
          <div>
            <h2 id="why" className="text-lg font-semibold">Why this score</h2>
            <p className="mt-1 max-w-[68ch] leading-relaxed text-foreground-secondary">{explain(match, name).join(" ")}</p>
          </div>
          <p className="text-sm text-muted-foreground">VectorPath estimate, version {result.scoringVersion}. It compares roles and does not predict hiring.</p>
          <div className="flex flex-wrap gap-3">
            <Link href={`${base}/roles/${soc}/plan`} className={stateActionClass}>Open learning plan</Link>
            <Link href={`${base}/paths?to=${soc}`} className={stateSecondaryActionClass}>Find routes here</Link>
          </div>
        </div>
      </section>

      <RoleAdvice match={match} />

      <section aria-labelledby="gaps">
        <h2 id="gaps" className="text-xl font-semibold">What the role asks for</h2>
        <p className="mb-6 mt-2 max-w-[68ch] text-sm leading-relaxed text-foreground-secondary">
          {plural(workload.items.length, "gap")} and {formatHours(workload.workload.totalHours).toLowerCase()} of study in total. {formatWeeks(result.reach.weeks)} at {plural(profile.weeklyHours, "hour")} a week. Hours are default estimates per kind of skill, not course lengths.
        </p>
        <GapMatrix refData={ctx.ref} requirements={role.requirements} coverages={result.fit.coverages} workload={workload} />
      </section>

      <section aria-labelledby="demand">
        <h2 id="demand" className="text-xl font-semibold">Demand in {IN_COUNTRY[profile.country]}</h2>
        <div className="mt-3 max-w-[68ch] space-y-3 leading-relaxed text-foreground-secondary">
          {demand.noMarketData ? <p>No market data is available, so Demand uses a neutral middle value.</p> : (
            <p>
              This role is grouped under {role.sector}. That sector grew by{" "}
              {new Intl.ListFormat("en-GB").format(series.flatMap((y) => (y.growthPercent === null ? [] : [`${y.growthPercent.toFixed(1)}% in ${y.year}`])))}.
              It describes the whole sector, not openings for this job.
            </p>
          )}
          {demand.forecastApplied && forecast?.growthPercent != null
            ? <p><span className="font-medium text-projected">Projection:</span> the World Bank expects the whole economy to grow {forecast.growthPercent.toFixed(1)}% in {forecast.year}.</p>
            : <p>{NO_FORECAST[profile.country] ?? "No growth forecast is available."}</p>}
          <p className="text-sm text-muted-foreground">Data support: {demand.support}. World Bank data recorded {formatDate(ctx.macro.recordedOn)}. <Link href={`/market/${profile.country}`} className={linkClass}>See the country’s sectors</Link></p>
        </div>
      </section>

      <section aria-labelledby="adzuna">
        <h2 id="adzuna" className="mb-3 text-xl font-semibold">Jobs and salaries</h2>
        <LocalJobs country={profile.country} role={{ soc, title: role.title }} />
      </section>

      <section aria-labelledby="ads">
        <h2 id="ads" className="mb-3 text-xl font-semibold">Remote job ads</h2>
        <RemoteJobs country={profile.country} role={{ soc, title: role.title }} />
      </section>

      <section aria-labelledby="outlook">
        <h2 id="outlook" className="mb-4 text-xl font-semibold">Future outlook</h2>
        <OutlookPanel />
      </section>

      <section aria-labelledby="work">
        <h2 id="work" className="text-xl font-semibold">What people in this role do</h2>
        {facts === "loading" ? <p role="status" className="mt-3 text-sm text-muted-foreground">Loading tasks</p>
          : facts === "failed" ? <p className="mt-3 text-sm text-muted-foreground">Task details did not load. Reload the page to try again.</p>
          : (
            <>
              <ul className="mt-3 max-w-[72ch] list-disc space-y-2 pl-5 leading-relaxed text-foreground-secondary marker:text-primary">{facts.tasks.map((t) => <li key={t}>{t}</li>)}</ul>
              {facts.education.length > 0 && (
                <p className="mt-5 max-w-[68ch] text-sm leading-relaxed text-foreground-secondary">
                  Education reported by US workers in O*NET: {facts.education.map((e) => `${e.label} (${Math.round(e.percent)}%)`).join("; ")}. Rules, licences and degrees differ by country, and courses do not replace them.
                </p>
              )}
            </>
          )}
      </section>
    </article>
  );
}
