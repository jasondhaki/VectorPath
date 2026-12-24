import { CATEGORY, CATEGORY_ORDER, formatHours, levelWord } from "@/components/shared/format";
import type { WorkloadResult } from "@/lib/domain/plan/workload";
import type { Reference } from "@/lib/domain/match/reference";
import type { RequirementCoverage, ScoredRequirement } from "@/types/scoring";
import { StateTag } from "./state-tag";

interface Props {
  refData: Reference;
  requirements: readonly ScoredRequirement[];
  coverages: readonly RequirementCoverage[];
  workload: WorkloadResult;
}

const ORDER = { "to-build": 0, transferable: 1, partial: 2, have: 3 } as const;

/** Every requirement, biggest gaps first, grouped by kind. */
export function GapMatrix({ refData, requirements, coverages, workload }: Props) {
  const cover = new Map(coverages.map((c) => [c.requirementId, c]));
  const hours = new Map(workload.workload.uncoveredItems.map((u) => [u.requirementId, u.hours]));
  return (
    <div className="space-y-8">
      {CATEGORY_ORDER.map((cat) => {
        const rows = requirements.flatMap((r) => {
          const c = cover.get(r.id);
          return r.category === cat && c ? [{ r, c }] : [];
        }).sort((a, b) => ORDER[a.c.state] - ORDER[b.c.state] || b.r.weight - a.r.weight);
        if (rows.length === 0) return null;
        return (
          <table key={cat} className="w-full border-collapse text-left text-sm">
            <caption className="pb-2 text-left font-heading text-base font-semibold">{CATEGORY[cat]}</caption>
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Requirement</th>
                <th scope="col" className="w-28 py-2 pr-3 font-medium max-sm:hidden">You</th>
                <th scope="col" className="w-28 py-2 pr-3 font-medium max-sm:hidden">Needed</th>
                <th scope="col" className="w-28 py-2 pr-3 font-medium">Status</th>
                <th scope="col" className="w-24 py-2 text-right font-medium">Study</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ r, c }) => {
                const h = hours.get(r.id) ?? 0;
                const you = levelWord(c.effective * r.requiredLevel);
                const needed = levelWord(r.requiredLevel);
                return (
                  <tr key={r.id} className="border-b border-border">
                    <th scope="row" className="py-2.5 pr-3 font-medium">{refData.skills.get(r.id)?.name ?? r.id}</th>
                    <td className="py-2.5 pr-3 text-foreground-secondary max-sm:hidden">{you}</td>
                    <td className="py-2.5 pr-3 text-foreground-secondary max-sm:hidden">{you === needed && c.state !== "have" ? `${needed} (higher)` : needed}</td>
                    <td className="py-2.5 pr-3"><StateTag state={c.state} /></td>
                    <td className="py-2.5 text-right tabular-nums text-foreground-secondary">{h > 0 ? formatHours(h) : "None"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}
