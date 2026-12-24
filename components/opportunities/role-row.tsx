import { Leaf } from "lucide-react";
import Link from "next/link";
import { FactorStrip, Score } from "@/components/shared/factor-strip";
import { formatWeeks, plural } from "@/components/shared/format";
import type { RoleMatch } from "@/lib/domain/match/engine";

export function GreenMark() {
  return <span className="inline-flex items-center gap-1 text-have"><Leaf aria-hidden className="size-3.5" />Green role</span>;
}

export function RoleRow({ match, profileId, rank }: { match: RoleMatch; profileId: string; rank?: number }) {
  const { role, result } = match;
  const covered = result.fit.coverages.filter((c) => c.state === "have").length;
  return (
    <li className="relative grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 border-b border-border px-2 py-4 last:border-b-0 hover:bg-raised sm:px-4 lg:grid-cols-[1.75rem_minmax(0,1fr)_16rem_5rem]">
      <span className="text-sm tabular-nums text-muted-foreground">{rank}</span>
      <div className="min-w-0">
        <h3 className="text-base font-semibold leading-snug">
          <Link href={`/p/${profileId}/roles/${role.soc}`} className="after:absolute after:inset-0 after:content-['']">{role.title}</Link>
        </h3>
        <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-foreground-secondary">
          <span>{formatWeeks(result.reach.weeks)}{result.reach.weeks > 0 && " of study"}</span>
          <span>{covered} of {plural(role.requirements.length, "requirement")} met</span>
          {role.green && <GreenMark />}
        </p>
      </div>
      <div className="col-span-2 col-start-2 row-start-2 lg:col-span-1 lg:col-start-3 lg:row-start-1"><FactorStrip result={result} /></div>
      <div className="col-start-3 row-start-1 text-right lg:col-start-4"><Score value={result.opportunity} /></div>
    </li>
  );
}
