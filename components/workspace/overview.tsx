"use client";

import Link from "next/link";
import { useMemo } from "react";
import { RoleRow } from "@/components/opportunities/role-row";
import { TransitMap } from "@/components/paths/transit-map";
import { linkClass, panelClass } from "@/components/shared/controls";
import { EmptyState } from "@/components/shared/empty-state";
import { formatWeeks, plural } from "@/components/shared/format";
import { PageHeader } from "@/components/shared/page-header";
import { stateActionClass } from "@/components/shared/state-panel";
import { IN_COUNTRY, NO_JOBS } from "@/lib/config/regions";
import { enumeratePaths, selectRoutes } from "@/lib/domain/paths/search";
import { useWorkspace } from "./workspace";

export function Overview() {
  const { profile, ctx, set, ranking } = useWorkspace();
  const base = `/p/${profile.id}`;
  const top = ranking.ranked.slice(0, 3).flatMap((r) => set.matches.get(r.candidate.result.soc) ?? []);
  const routes = useMemo(() => {
    const green = new Set([...ctx.ref.roles.values()].filter((r) => r.green).map((r) => r.soc));
    return selectRoutes(enumeratePaths(ctx.ref, profile, set, ranking.ranked.map((r) => r.candidate.result.soc), green)).map((r) => ({
      weeks: r.weeks, target: r.target,
      hops: r.hops.map((h) => ({ ...h, title: ctx.ref.roles.get(h.soc)?.title ?? h.soc, green: ctx.ref.roles.get(h.soc)?.green ?? false })),
    }));
  }, [ctx, profile, set, ranking]);
  const held = profile.roles[0] ? ctx.ref.roles.get(profile.roles[0].soc)?.title : undefined;
  const best = top[0];
  const confirmed = profile.skills.length;
  return (
    <>
      <PageHeader title={profile.name}>
        {profile.headline && <p>{profile.headline}</p>}
        <p>{plural(confirmed, "confirmed skill")} and {plural(profile.roles.length, "past job")}, compared with roles in {IN_COUNTRY[profile.country]}. <Link href={`${base}/skills`} className={linkClass}>Review skills</Link></p>
      </PageHeader>
      <div className="space-y-12">
        <section aria-labelledby="top">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="top" className="text-xl font-semibold">Best matches</h2>
            {top.length > 0 && <Link href={`${base}/roles`} className={linkClass}>See all {ranking.ranked.length}</Link>}
          </div>
          {top.length === 0 ? <EmptyState headingLevel={3} title="No matches yet" reason="Add a skill or a past job, or loosen the filters." action={<Link href={`${base}/skills`} className={stateActionClass}>Add skills</Link>} />
            : <ol className={panelClass}>{top.map((m, i) => <RoleRow key={m.role.soc} match={m} profileId={profile.id} rank={i + 1} />)}</ol>}
        </section>
        {best && (
          <section aria-labelledby="next" className="border-l-4 border-primary pl-5">
            <h2 id="next" className="text-xl font-semibold">Next step</h2>
            <p className="mt-2 max-w-[68ch] leading-relaxed text-foreground-secondary">
              {best.workload.items.length === 0 ? `No gaps were found for ${best.role.title}. Check the skills guessed from past jobs before relying on that.`
                : `Close ${plural(best.workload.items.length, "gap")} to line up with ${best.role.title}. ${formatWeeks(best.result.reach.weeks)} of study at ${plural(profile.weeklyHours, "hour")} a week.`}
            </p>
            <Link href={`${base}/roles/${best.role.soc}${best.workload.items.length > 0 ? "/plan" : ""}`} className={`${stateActionClass} mt-4`}>{best.workload.items.length > 0 ? "Open learning plan" : "See the role"}</Link>
          </section>
        )}
        {routes.length > 0 && (
          <section aria-labelledby="routes">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 id="routes" className="text-xl font-semibold">Routes into green work</h2>
              <Link href={`${base}/paths`} className={linkClass}>Open career paths</Link>
            </div>
            <div className={`${panelClass} p-5`}>
              <TransitMap origin={held ?? "No past job listed"} routes={routes} className="hidden lg:block" />
              <ul className="space-y-3 text-sm lg:sr-only">
                {routes.map((r) => <li key={r.hops.map((h) => h.soc).join()}><span className="font-medium">{r.hops.map((h) => h.title).join(", then ")}</span><span className="block text-muted-foreground">{formatWeeks(r.weeks)}{r.weeks > 0 && " of study"}</span></li>)}
              </ul>
            </div>
          </section>
        )}
        <section aria-labelledby="missing">
          <h2 id="missing" className="text-xl font-semibold">What is missing</h2>
          <p className="mt-2 max-w-[68ch] leading-relaxed text-foreground-secondary">{NO_JOBS[profile.country]} <Link href={`/market/${profile.country}`} className={linkClass}>See sector growth</Link></p>
        </section>
      </div>
    </>
  );
}
