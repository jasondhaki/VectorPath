"use client";

import Link from "next/link";
import { useState } from "react";
import { panelClass, linkClass } from "@/components/shared/controls";
import { EmptyState } from "@/components/shared/empty-state";
import { plural } from "@/components/shared/format";
import { PageHeader } from "@/components/shared/page-header";
import { stateActionClass, stateSecondaryActionClass } from "@/components/shared/state-panel";
import { useWorkspace } from "@/components/workspace/workspace";
import { IN_COUNTRY } from "@/lib/config/regions";
import { PreferenceFilters } from "./preference-filters";
import { RoleRow } from "./role-row";

const PAGE = 10;

export function OpportunitiesView() {
  const { profile, ranking, set, update } = useWorkspace();
  const [limit, setLimit] = useState(PAGE);
  const shown = ranking.ranked.slice(0, limit);
  const hasInput = profile.roles.length > 0 || profile.skills.length > 0;
  const row = (soc: string, rank?: number) => {
    const match = set.matches.get(soc);
    return match ? <RoleRow key={soc} match={match} profileId={profile.id} {...(rank === undefined ? {} : { rank })} /> : null;
  };
  return (
    <>
      <PageHeader title="Opportunities">
        {plural(ranking.ranked.length, "role")} scored for {IN_COUNTRY[profile.country]} at {plural(profile.weeklyHours, "study hour")} a week. A score compares roles with each other. It is not the chance of getting hired.{" "}
        <Link href="/methodology" className={linkClass}>How scoring works</Link>
      </PageHeader>
      <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <section aria-labelledby="filters">
          <details className={`${panelClass} lg:hidden`}>
            <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">Filter roles</summary>
            <div className="border-t border-border p-4"><PreferenceFilters value={profile.preferences} onChange={(preferences) => { setLimit(PAGE); update({ preferences }); }} /></div>
          </details>
          <div className="hidden lg:block">
            <h2 id="filters" className="mb-4 text-lg font-semibold">Filter roles</h2>
            <PreferenceFilters value={profile.preferences} onChange={(preferences) => { setLimit(PAGE); update({ preferences }); }} />
          </div>
        </section>
        <div className="min-w-0 space-y-10">
          <section aria-labelledby="ranked">
            <h2 id="ranked" className="mb-3 text-lg font-semibold">Best matches</h2>
            <p role="status" className="sr-only">{plural(ranking.ranked.length, "role")} match the filters</p>
            {!hasInput ? (
              <EmptyState headingLevel={3} title="Add a skill or a past job first" reason="There is nothing to compare roles with yet." action={<Link href={`/p/${profile.id}/skills`} className={stateActionClass}>Add skills</Link>} />
            ) : shown.length === 0 ? (
              <EmptyState headingLevel={3} title="No roles pass these filters" reason="Try more career fields, or turn off the rule about using half of these skills."
                action={<button type="button" className={stateActionClass} onClick={() => update({ preferences: { minZone: null, fields: [], reuseSkills: false, greenOnly: false } })}>Clear all filters</button>} />
            ) : (
              <>
                <ol className={panelClass}>{shown.map((r) => row(r.candidate.result.soc, r.rank))}</ol>
                {limit < ranking.ranked.length && (
                  <button type="button" onClick={() => setLimit(limit + 20)} className={`${stateSecondaryActionClass} mt-4`}>Show more roles</button>
                )}
                <p className="mt-4 max-w-[68ch] text-sm text-muted-foreground">
                  The first ten hold at most three roles from the same job family{ranking.relaxedSlots > 0 ? ", relaxed here because too few families pass the filters" : ""}. After that, roles are in plain score order.
                </p>
              </>
            )}
          </section>
          {ranking.held.length > 0 && (
            <section aria-labelledby="held-roles">
              <h2 id="held-roles" className="mb-3 text-lg font-semibold">Jobs already held</h2>
              <ul className={panelClass}>{ranking.held.map((c) => row(c.result.soc))}</ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
