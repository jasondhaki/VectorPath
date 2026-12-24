"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { linkClass, panelClass } from "@/components/shared/controls";
import { formatHours, plural } from "@/components/shared/format";
import { useWorkspace } from "@/components/workspace/workspace";
import { adviseRole } from "@/lib/domain/match/advice";
import type { RoleMatch } from "@/lib/domain/match/engine";

/** Below this many confirmed skills, a score says little. */
const FEW = 8;
const points = (n: number) => Math.round(n);

/** Guided questions, each answered by recalculating the score. The chat page offers the same ones. */
export function useRoleAnswers(match: RoleMatch): [string, ReactNode][] {
  const { ctx, set, ranking, profile } = useWorkspace();
  const advice = useMemo(() => adviseRole(ctx, match), [ctx, match]);
  const name = (id: string) => ctx.ref.skills.get(id)?.name ?? id;
  const now = points(advice.now);
  const best = set.matches.get(ranking.ranked[0]?.candidate.result.soc ?? "");
  const guessed = ctx.skills.filter((s) => s.source === "role").length;
  const own = ctx.skills.length - guessed;
  return [
    ["What should I learn first?", advice.steps.length === 0 ? <p key="a">Closing any single gap would not move this score. The full plan covers them together.</p> : (
      <div key="a">
        <p>These single gaps would raise the score most. Each line closes one gap and leaves the rest as they are.</p>
        <ol className="mt-3 space-y-2">
          {advice.steps.map((s) => <li key={s.id}><span className="font-medium text-foreground">{name(s.id)}</span>: {now} to {points(s.score)}, after {formatHours(s.hours).toLowerCase()} of study</li>)}
        </ol>
      </div>
    )],
    ...(advice.moreHours ? [["What if I had more time each week?", points(advice.moreHours.score) === now
      ? <p key="b">Going from {plural(profile.weeklyHours, "hour")} to {advice.moreHours.weeklyHours} a week leaves the score at {now}. You would finish sooner, but the gaps stay the same.</p>
      : <p key="b">Going from {plural(profile.weeklyHours, "hour")} to {advice.moreHours.weeklyHours} a week takes the score from {now} to {points(advice.moreHours.score)}.</p>] satisfies [string, ReactNode]] : []),
    ["Is another role a better match?", !best ? <p key="c">No role passes the current filters, so there is nothing to compare with.</p>
      : best.role.soc === match.role.soc ? <p key="c">No. This is the best match under the current filters.</p>
      : points(best.result.opportunity) <= now ? <p key="c">Not under the current filters. The top role shown is <Link href={`/p/${profile.id}/roles/${best.role.soc}`} className={linkClass}>{best.role.title}</Link>, at {points(best.result.opportunity)}.</p>
      : <p key="c"><Link href={`/p/${profile.id}/roles/${best.role.soc}`} className={linkClass}>{best.role.title}</Link> scores {points(best.result.opportunity)}, against {now} here. A higher score means a closer match, not a better job.</p>],
    ["How sure is this score?", <p key="d">It rests on {plural(own, "skill")} you confirmed and {guessed} guessed from past jobs. {guessed > own ? <>Guesses can be generous. <Link href={`/p/${profile.id}/skills`} className={linkClass}>Check them</Link> to make the score more reliable.</> : own < FEW ? <>That is little to go on. <Link href={`/p/${profile.id}/skills`} className={linkClass}>Add more skills</Link> to make the score more reliable.</> : "Most of it comes from what you entered."}</p>],
  ];
}

export function RoleAdvice({ match }: { match: RoleMatch }) {
  const { profile } = useWorkspace();
  const rows = useRoleAnswers(match);
  return (
    <section aria-labelledby="advice">
      <h2 id="advice" className="text-xl font-semibold">Questions about this role</h2>
      <p className="mb-4 mt-2 max-w-[68ch] text-sm text-foreground-secondary">Answers are recalculated from this profile with the same formula as the score. No AI model writes them.</p>
      <div className={`${panelClass} divide-y divide-border`}>
        {rows.map(([q, a]) => (
          <details key={q}>
            <summary className="min-h-11 cursor-pointer px-4 py-3 font-medium">{q}</summary>
            <div className="max-w-[68ch] px-4 pb-4 leading-relaxed text-foreground-secondary">{a}</div>
          </details>
        ))}
      </div>
      <p className="mt-4"><Link href={`/p/${profile.id}/advisor`} className={linkClass}>Open AI chat</Link></p>
    </section>
  );
}
