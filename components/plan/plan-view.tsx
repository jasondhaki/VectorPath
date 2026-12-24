"use client";

import Link from "next/link";
import { useState } from "react";
import { linkClass, panelClass } from "@/components/shared/controls";
import { formatDate, formatHours, formatMinutes, plural } from "@/components/shared/format";
import { UnavailableState } from "@/components/shared/no-data-state";
import { PageHeader } from "@/components/shared/page-header";
import { stateActionClass } from "@/components/shared/state-panel";
import { useProgress } from "@/components/workspace/profile-store";
import { useWorkspace } from "@/components/workspace/workspace";
import { searchLinks, STARTERS, STARTERS_CHECKED } from "@/lib/config/starters";
import { planFor } from "@/lib/domain/match/engine";
import { estimatedLearningCompletion } from "@/lib/domain/plan/phases";

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function PlanView({ soc }: { soc: string }) {
  const { ctx, set, profile, readOnly } = useWorkspace();
  const [start, setStart] = useState(localToday);
  const [saved, save] = useProgress();
  const [demoDone, setDemoDone] = useState<ReadonlySet<string>>(new Set());
  const match = set.matches.get(soc);
  const base = `/p/${profile.id}`;
  if (!match) return <UnavailableState headingLevel={1} title="No plan for this role" reason="It has no usable requirement ratings, so its gaps are unknown." action={<Link href={`${base}/roles`} className={stateActionClass}>See scored roles</Link>} />;

  const plan = planFor(match);
  const done = readOnly ? demoDone : saved;
  // Keyed by requirement, so progress survives a change of weekly hours or phase order.
  const key = (id: string) => `${soc}:${id}`;
  const toggle = (id: string, on: boolean) => {
    if (!readOnly) return save(key(id), on);
    setDemoDone((prev) => { const next = new Set(prev); if (on) next.add(key(id)); else next.delete(key(id)); return next; });
  };
  const items = match.workload.items;
  const finished = items.filter((i) => done.has(key(i.requirementId))).length;
  const hours = match.workload.workload.totalHours;

  return (
    <>
      <Link href={`${base}/roles/${soc}`} className="inline-flex min-h-11 items-center text-sm text-foreground-secondary underline underline-offset-4 hover:text-foreground">Back to the role</Link>
      <PageHeader title={`Learning plan for ${match.role.title}`}>Every gap for this role, packed into the study time you have each week. The biggest gaps come first.</PageHeader>
      {items.length === 0 ? (
        <UnavailableState title="Nothing to study" reason="The current profile meets every requirement O*NET rates for this role. Check the skills list if that looks wrong: levels guessed from past jobs can be generous." action={<Link href={`${base}/skills`} className={stateActionClass}>Review skills</Link>} />
      ) : (
        <>
          <div className={`${panelClass} mb-10 p-5`}>
          <dl className="grid gap-5 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-muted-foreground">Estimated learning completion</dt>
              <dd className="mt-1 font-heading text-xl font-semibold">{formatDate(estimatedLearningCompletion(start, hours, profile.weeklyHours))}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Total study</dt>
              <dd className="mt-1 font-heading text-xl font-semibold">{formatHours(hours)}</dd>
              <dd className="text-sm text-foreground-secondary">at {plural(profile.weeklyHours, "hour")} a week</dd>
            </div>
            <div>
              <dt><label htmlFor="plan-start" className="text-sm text-muted-foreground">Start date</label></dt>
              <dd><input id="plan-start" type="date" required value={start} onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) setStart(e.target.value); }} className="mt-1 min-h-11 rounded-md border border-input bg-raised px-3 text-sm" /></dd>
            </div>
          </dl>
            <div className="mt-5">
              <p role="status" className="text-sm text-foreground-secondary">{finished} of {plural(items.length, "gap")} marked done</p>
              <div aria-hidden className="mt-2 h-1.5 rounded-full bg-raised"><div className="h-full rounded-full bg-have" style={{ width: `${(finished / items.length) * 100}%` }} /></div>
            </div>
          </div>
          <ol className="relative space-y-10 border-l-4 border-route-1 pl-6 md:pl-8">
            {plan.phases.map((phase, i) => (
              <li key={phase.index} className="relative">
                <span aria-hidden className="absolute -left-[2.2rem] top-1 size-5 rounded-full border-4 border-route-1 bg-background md:-left-[2.7rem]" />
                <h2 className="text-lg font-semibold">Phase {i + 1}</h2>
                <p className="text-sm text-muted-foreground">{formatHours(phase.hours)}, {phase.weeks < 1 ? "under a week" : `about ${plural(Math.round(phase.weeks), "week")}`}</p>
                <ul className="mt-3 divide-y divide-border">
                  {phase.segments.map((s) => s.requirementIds.map((id) => {
                    const skill = ctx.ref.skills.get(id);
                    const label = skill?.name ?? id;
                    const starter = STARTERS[id];
                    return (
                      <li key={`${s.key}${id}`} className="py-3">
                        <label className="flex min-h-11 cursor-pointer items-center gap-3">
                          <input type="checkbox" checked={done.has(key(id))} onChange={(e) => toggle(id, e.target.checked)} className="size-5 accent-primary" />
                          <span className="flex-1 font-medium">{label}{s.segment > 0 && " (continued)"}</span>
                          <span className="text-sm tabular-nums text-foreground-secondary">{formatHours(s.hours)}</span>
                        </label>
                        <p className="flex flex-wrap gap-x-5 pl-8 text-sm text-muted-foreground">
                          {starter && <a href={starter.url} className={linkClass}>Start with {starter.title} ({starter.provider}{starter.minutes ? `, ${formatMinutes(starter.minutes)}` : ""})</a>}
                          {searchLinks(label).map((l) => <a key={l.provider} href={l.url} className="underline underline-offset-4 hover:text-foreground">Search {l.provider}</a>)}
                        </p>
                      </li>
                    );
                  }))}
                </ul>
              </li>
            ))}
          </ol>
          <div className="mt-10 max-w-[68ch] space-y-2 text-sm leading-relaxed text-muted-foreground">
            <p>Hours are planning defaults: 20 for a tool, 30 for a knowledge area and 15 for any other skill, reduced by what is already known. “Start with” links are free and were last checked on {formatDate(STARTERS_CHECKED)}, but no subject expert has reviewed them. Search links open unreviewed results.</p>
            <p>The date is when the study could be finished, rounded up to a full week. It says nothing about when, or whether, someone gets hired, and it leaves out any licence or degree the job needs.</p>
          </div>
        </>
      )}
    </>
  );
}

/** Plan tab: one plan per target role, so ask which one. */
export function PlanChooser() {
  const { ranking, set, profile } = useWorkspace();
  const rows = ranking.ranked.slice(0, 8).flatMap((r) => set.matches.get(r.candidate.result.soc) ?? []);
  return (
    <>
      <PageHeader title="Learning plans">Pick a role to see its plan. These are the current best matches.</PageHeader>
      {rows.length === 0 ? <UnavailableState title="No roles to plan for" reason="Nothing passes the current filters." action={<Link href={`/p/${profile.id}/roles`} className={stateActionClass}>Change filters</Link>} /> : (
        <ul className={`${panelClass} divide-y divide-border`}>
          {rows.map((m) => (
            <li key={m.role.soc}>
              <Link href={`/p/${profile.id}/roles/${m.role.soc}/plan`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 px-4 py-3 hover:bg-raised">
                <span className="font-medium">{m.role.title}</span>
                <span className="text-sm text-foreground-secondary">{plural(m.workload.items.length, "gap")}, {formatHours(m.workload.workload.totalHours).toLowerCase()}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
