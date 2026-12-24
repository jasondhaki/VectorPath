import { matchRole, type MatchContext, type RoleMatch } from "./engine";

export interface Step { id: string; hours: number; score: number }
export interface Advice {
  now: number;
  /** Single gaps that raise the score most when closed, best first. Scores come from the normal formula. */
  steps: Step[];
  /** The score at a longer study week, or null when the week is already at the limit. */
  moreHours: { weeklyHours: number; score: number } | null;
}

const MAX_HOURS = 40;

/** Answers "what if" questions by rescoring the role with one thing changed. */
export function adviseRole(ctx: MatchContext, match: RoleMatch): Advice {
  const now = match.result.opportunity;
  const required = new Map(match.role.requirements.map((r) => [r.id, r.requiredLevel]));
  const rescore = (c: MatchContext) => matchRole(c, match.role)?.result.opportunity ?? now;
  const steps = match.workload.workload.uncoveredItems.map(({ requirementId: id, hours }) => {
    const levels = [...ctx.levels.filter((l) => l.id !== id), { id, level: required.get(id) ?? 1 }];
    return { id, hours, score: rescore({ ...ctx, levels }) };
  }).filter((s) => s.score > now).sort((a, b) => b.score - a.score || a.hours - b.hours || a.id.localeCompare(b.id)).slice(0, 3);
  const { weeklyHours } = ctx.profile;
  const more = Math.min(MAX_HOURS, weeklyHours * 2);
  return { now, steps, moreHours: more > weeklyHours ? { weeklyHours: more, score: rescore({ ...ctx, profile: { ...ctx.profile, weeklyHours: more } }) } : null };
}
