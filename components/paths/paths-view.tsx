"use client";

import { Leaf } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { linkClass, panelClass } from "@/components/shared/controls";
import { formatWeeks, plural } from "@/components/shared/format";
import { UnavailableState } from "@/components/shared/no-data-state";
import { PageHeader } from "@/components/shared/page-header";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { RolePicker } from "@/components/skills/pickers";
import { useWorkspace } from "@/components/workspace/workspace";
import { moveWorkload, type MatchContext, type MatchSet } from "@/lib/domain/match/engine";
import { enumeratePaths, PATH_LIMITS, selectRoutes, type CareerPath } from "@/lib/domain/paths/search";
import { cn } from "@/lib/utils";
import { routeBackground, TransitMap } from "./transit-map";

/** The highest-priority gaps for one move. */
function hopGaps(ctx: MatchContext, set: MatchSet, path: CareerPath, index: number): string[] {
  const hop = path.hops[index];
  const prev = path.hops[index - 1];
  const to = hop && ctx.ref.roles.get(hop.soc);
  const from = prev && ctx.ref.roles.get(prev.soc);
  const workload = !to ? null : from ? moveWorkload(from, to, ctx.profile.weeklyHours) : (set.matches.get(to.soc)?.workload ?? null);
  return (workload?.items ?? []).slice().sort((a, b) => b.priority - a.priority).slice(0, 4).map((i) => ctx.ref.skills.get(i.requirementId)?.name ?? i.requirementId);
}

export function PathsView() {
  const { ctx, set, ranking, profile } = useWorkspace();
  const params = useSearchParams();
  const router = useRouter();
  const [selected, setSelected] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  const { ref } = ctx;
  const target = ref.roles.get(params.get("to") ?? "") ?? null;
  const targetSoc = target?.soc ?? null;

  const routes = useMemo(() => {
    const targets = targetSoc ? new Set([targetSoc]) : new Set([...ref.roles.values()].filter((r) => r.green).map((r) => r.soc));
    return selectRoutes(enumeratePaths(ref, profile, set, ranking.ranked.map((r) => r.candidate.result.soc), targets));
  }, [ref, profile, set, ranking, targetSoc]);

  const base = `/p/${profile.id}`;
  const go = (soc: string | null) => { setSelected(null); setChoosing(false); router.replace(soc ? `${base}/paths?to=${soc}` : `${base}/paths`, { scroll: false }); };
  const title = (soc: string) => ref.roles.get(soc)?.title ?? soc;
  const held = profile.roles[0];
  const mapRoutes = routes.map((r) => ({ weeks: r.weeks, hops: r.hops.map((h) => ({ ...h, title: title(h.soc), green: ref.roles.get(h.soc)?.green ?? false })) }));

  return (
    <>
      <PageHeader title="Career paths">
        {target ? <>Routes to {target.title}, using jobs O*NET lists as related. Each stop is a job that builds part of what the next one needs.</>
          : <>Routes into green work, such as renewable energy and environmental protection. Each stop is a job that builds part of what the next one needs.</>}
      </PageHeader>
      <div className="mb-8 max-w-xl space-y-3">
        <div className="flex flex-wrap gap-3">
          <button type="button" aria-expanded={choosing} onClick={() => setChoosing(!choosing)} className={stateSecondaryActionClass}>{target ? "Choose another destination" : "Choose a destination"}</button>
          {target && <button type="button" onClick={() => go(null)} className={`${stateSecondaryActionClass} gap-2`}><Leaf aria-hidden className="size-4 text-have" />Show green routes</button>}
        </div>
        {choosing && <RolePicker refData={ref} label="Destination role" onPick={go} />}
      </div>

      {routes.length === 0 ? (
        <UnavailableState
          title={target ? "No route found" : "No green route found"}
          reason={`No chain of up to ${PATH_LIMITS.maxEdges} related jobs gets there within ${PATH_LIMITS.maxWeeks} weeks of study. More study hours a week, or another destination, may open one.`}
          action={<Link href={target ? `${base}/roles/${target.soc}` : `${base}/roles`} className={stateActionClass}>{target ? "See the role’s gaps" : "See opportunities"}</Link>}
        />
      ) : (
        <>
          <div className={`${panelClass} mb-8 hidden p-6 lg:block`}>
            <TransitMap origin={held ? title(held.soc) : "No past job listed"} routes={mapRoutes} selected={selected} />
          </div>
          <h2 className="mb-4 text-xl font-semibold">{plural(routes.length, "route")}</h2>
          <ol className="grid gap-5 lg:grid-cols-3">
            {routes.map((route, i) => (
              <li key={route.hops.map((h) => h.soc).join()} className={cn("rounded-lg border bg-card p-5", selected === i ? "border-foreground" : "border-border")}>
                <div aria-hidden className={cn("mb-4 h-1.5 w-16 rounded-full", routeBackground(i))} />
                <h3 className="text-lg font-semibold leading-snug">To {title(route.target)}</h3>
                <p className="mt-1 text-sm text-foreground-secondary">{formatWeeks(route.weeks)}{route.weeks > 0 && " of study"} over {plural(route.hops.length, "move")}</p>
                {route.nonLinear && <p className="mt-1 text-sm text-foreground-secondary">Changes career field</p>}
                <ol className="mt-5 space-y-5">
                  {route.hops.map((h, n) => {
                    const gaps = hopGaps(ctx, set, route, n);
                    return (
                      <li key={h.soc} className="relative border-l-2 border-line-strong pl-4">
                        <Link href={`${base}/roles/${h.soc}`} className={linkClass}>{title(h.soc)}</Link>
                        <p className="mt-1 text-sm text-foreground-secondary">{h.weeks > 0 ? `${formatWeeks(h.weeks)} of study` : "No study estimated"}</p>
                        {gaps.length > 0 && <p className="mt-1 text-sm text-muted-foreground">To learn: {new Intl.ListFormat("en-GB").format(gaps)}</p>}
                      </li>
                    );
                  })}
                </ol>
                <div className="mt-5 hidden lg:block"><button type="button" aria-pressed={selected === i} onClick={() => setSelected(selected === i ? null : i)} className={stateSecondaryActionClass}>
                  {selected === i ? "Show all on map" : "Highlight on map"}
                </button></div>
              </li>
            ))}
          </ol>
          <p className="mt-8 max-w-[72ch] text-sm leading-relaxed text-muted-foreground">
            These are modelled routes, not hiring patterns. The first move uses this profile’s own gaps. Later moves assume full competence in the stop before, and time spent working in each job is not counted. Green roles were picked by title, not from an official classification.
          </p>
        </>
      )}
    </>
  );
}
