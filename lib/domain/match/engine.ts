import { z } from "zod";
import type { FitBreakdown, OpportunityResult, UserSkillLevel } from "@/types/scoring";
import { packPhases, type PhasePlan } from "../plan/phases";
import { computeWorkload, type WorkloadResult } from "../plan/workload";
import type { DemandInput } from "../scoring/demand";
import { computeFit } from "../scoring/fit";
import { scoreRole } from "../scoring/opportunity";
import { rankRoles, type RankCandidate, type RankOutput } from "../scoring/rank";
import { WEIGHTS } from "../scoring/weights";
import { inferredDescriptorLevel, resolveEffectiveLevel, softwareProficiencyLevel } from "../scoring/requirements";
import type { Reference, RefRole, Sector } from "./reference";

// Composes the locked astra-v1 scoring and plan functions over the public reference. Pure: runs identically in the
// browser, at build time and in tests. It adds no formula of its own.

export const COUNTRY_CODES = ["BD", "IN", "GB", "US"] as const;
export type Country = (typeof COUNTRY_CODES)[number];

const YearValue = z.object({ year: z.number().int(), growthPercent: z.number().nullable() });
const ByCountry = z.object({ BD: z.array(YearValue), IN: z.array(YearValue), GB: z.array(YearValue), US: z.array(YearValue) });
export const MacroFileSchema = z.object({
  recordedOn: z.iso.date(),
  license: z.string(),
  wdiVintage: z.iso.date(),
  gepVintage: z.iso.date(),
  sectors: z.object({ agriculture: ByCountry, industry: ByCountry, manufacturing: ByCountry, services: ByCountry }),
  forecast: ByCountry,
});
export type MacroFile = z.infer<typeof MacroFileSchema>;

export const ProfileSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["demo", "browser"]),
  name: z.string().min(1).max(80),
  headline: z.string().max(200),
  country: z.enum(COUNTRY_CODES),
  weeklyHours: z.number().int().min(1).max(40),
  /** Confirmed roles held, with years. */
  roles: z.array(z.object({ soc: z.string(), years: z.number().min(0).max(60) })).max(10),
  /** Confirmed skills with a self-reported or evidence-based proficiency 1–4. These override role inference. */
  skills: z.array(z.object({
    id: z.string(),
    level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    source: z.enum(["manual", "cv"]),
    quote: z.string().max(400).optional(),
  })).max(200),
  /** Role-inferred skills the person removed; inference never restores them. */
  removed: z.array(z.string()).max(200),
  /** Ranking filters the person chose. They hide roles; they never change a score. */
  preferences: z.object({
    /** Lowest O*NET Job Zone to show, or null for all. */
    minZone: z.number().int().min(1).max(5).nullable(),
    /** SOC major groups to show; empty = every field. */
    fields: z.array(z.string().regex(/^\d{2}$/)).max(22),
    /** Hide roles that ask for less than half of the person's listed strengths. */
    reuseSkills: z.boolean(),
    greenOnly: z.boolean(),
  }),
});
export type Profile = z.infer<typeof ProfileSchema>;

export interface ResolvedSkill { id: string; level: number; source: "manual" | "cv" | "role"; fromRole?: string; quote?: string }

/** Effective skills: explicit entries win (also when lower); otherwise the strongest confirmed-role inference. */
export function resolveSkills(ref: Reference, profile: Profile): ResolvedSkill[] {
  const out = new Map<string, ResolvedSkill>();
  const removed = new Set(profile.removed);
  for (const held of profile.roles) {
    const role = ref.roles.get(held.soc);
    if (!role) continue;
    for (const d of role.descriptorLevels) {
      if (removed.has(d.id)) continue;
      const level = inferredDescriptorLevel(d.level, held.years);
      if (level > (out.get(d.id)?.level ?? 0)) out.set(d.id, { id: d.id, level, source: "role", fromRole: held.soc });
    }
  }
  for (const s of profile.skills) {
    if (!ref.skills.has(s.id)) continue;
    const level = resolveEffectiveLevel(softwareProficiencyLevel(s.level), []) ?? 0;
    out.set(s.id, { id: s.id, level, source: s.source, ...(s.quote ? { quote: s.quote } : {}) });
  }
  return [...out.values()];
}

export function demandInput(macro: MacroFile, country: Country, sector: Sector): DemandInput {
  const year = Number(macro.recordedOn.slice(0, 4));
  const next = macro.forecast[country].find((f) => f.year === year + 1)?.growthPercent ?? null;
  return {
    asOf: macro.recordedOn,
    // No job-ad source is connected: posting evidence is absent, never zero.
    role: null, cohort: [],
    sector: macro.sectors[sector][country],
    forecast: next === null ? null : { growthPercent: next, vintage: macro.gepVintage },
  };
}

export function workloadFor(requirements: RefRole["requirements"], fit: FitBreakdown, weeklyHours: number): WorkloadResult {
  // No vetted course catalog exists yet, so every gap keeps the documented default hours (§7.3 step 3).
  return computeWorkload({ requirements, coverages: fit.coverages, knownItems: [], extraCoverage: [], edges: [], resources: [], weeklyHours });
}

export interface RoleMatch { role: RefRole; result: OpportunityResult; workload: WorkloadResult }

export interface MatchContext { ref: Reference; profile: Profile; macro: MacroFile; skills: ResolvedSkill[]; levels: UserSkillLevel[] }

export function createContext(ref: Reference, macro: MacroFile, profile: Profile): MatchContext {
  const skills = resolveSkills(ref, profile);
  return { ref, profile, macro, skills, levels: skills.map(({ id, level }) => ({ id, level })) };
}

/** SOC 2018 major groups present in O*NET. */
export const FIELDS: Readonly<Record<string, string>> = {
  "11": "Management", "13": "Business and finance", "15": "Computing and mathematics", "17": "Architecture and engineering",
  "19": "Science", "21": "Community and social service", "23": "Legal", "25": "Education and library", "27": "Arts, media and sport",
  "29": "Healthcare practice", "31": "Healthcare support", "33": "Protective service", "35": "Food service", "37": "Cleaning and grounds",
  "39": "Personal care", "41": "Sales", "43": "Office and administration", "45": "Farming, fishing and forestry",
  "47": "Construction and extraction", "49": "Installation and repair", "51": "Production", "53": "Transport and logistics",
};

/** Scores one role; null when it has no usable requirements (unscorable, never a perfect match). */
export function matchRole(ctx: MatchContext, role: RefRole): RoleMatch | null {
  const { profile, ref } = ctx;
  if (role.requirements.length === 0) return null;
  const fitInput = {
    requirements: role.requirements,
    userLevels: ctx.levels,
    neighbors: [],
    hasConfirmedMappedPriorRole: profile.roles.some((r) => ref.roles.has(r.soc)),
    confirmedDescriptorEvidenceCount: profile.skills.filter((s) => s.source === "cv" && ref.skills.get(s.id)?.category !== "software").length,
  };
  const fit = computeFit(fitInput);
  if (fit.kind === "unscorable") return null;
  const workload = workloadFor(role.requirements, fit.fit, profile.weeklyHours);
  const zones = profile.roles.flatMap((r) => ref.roles.get(r.soc)?.zone ?? []);
  const outcome = scoreRole({
    soc: role.soc,
    fit: fitInput,
    reach: {
      workload: workload.workload,
      targetZone: role.zone === null ? null : { zone: role.zone, scaleId: ref.zoneScale },
      userZone: zones.length === 0 ? null : { zone: Math.max(...zones), scaleId: ref.zoneScale },
    },
    demand: demandInput(ctx.macro, profile.country, role.sector),
  });
  return outcome.kind === "scored" ? { role, result: outcome.result, workload } : null;
}

/** Scores a role the first time it is asked for. Scoring all 910 up front froze phones for over a second per change. */
export interface MatchSet { matches: { get(soc: string): RoleMatch | undefined } }

export function createMatches(ctx: MatchContext): MatchSet {
  const cache = new Map<string, RoleMatch | undefined>();
  const get = (soc: string) => {
    if (!cache.has(soc)) {
      const role = ctx.ref.roles.get(soc);
      cache.set(soc, (role && matchRole(ctx, role)) ?? undefined);
    }
    return cache.get(soc);
  };
  return { matches: { get } };
}

export const REUSE_THRESHOLD = 0.5;

/** The skills a role must draw on to "use" someone's background: requirements of held roles plus explicit skills. */
export function strengths(ref: Reference, profile: Profile): ReadonlySet<string> {
  const removed = new Set(profile.removed);
  return new Set([
    ...profile.roles.flatMap((r) => ref.roles.get(r.soc)?.requirements.map((q) => q.id) ?? []),
    ...profile.skills.map((s) => s.id),
  ].filter((id) => !removed.has(id)));
}

/** Ranks with the person's preference filters. Held roles bypass them, so past experience is never lost. */
export function rankFor(ctx: MatchContext, set: MatchSet): RankOutput {
  const { ref, profile } = ctx;
  const { minZone, fields, reuseSkills, greenOnly } = profile.preferences;
  const mine = strengths(ref, profile);
  const years = new Map(profile.roles.map((r) => [r.soc, r.years]));
  const visible = (role: RefRole): boolean => {
    if (years.has(role.soc)) return true;
    if (minZone !== null && (role.zone === null || role.zone < minZone)) return false;
    if (fields.length > 0 && !fields.includes(role.majorGroup)) return false;
    if (reuseSkills && mine.size > 0) {
      const shared = role.requirements.filter((q) => mine.has(q.id)).length;
      if (shared / mine.size < REUSE_THRESHOLD) return false;
    }
    return true;
  };
  // Filter before scoring: a score depends only on its own role, so the ranking is the same and far cheaper.
  const candidates: RankCandidate[] = [];
  for (const role of ref.roles.values()) {
    const m = visible(role) ? set.matches.get(role.soc) : undefined;
    if (m) candidates.push({ result: m.result, minorGroup: role.minorGroup, sector: role.sector, green: role.green, heldConfirmedYears: years.get(role.soc) ?? null });
  }
  return rankRoles(candidates, { greenOnly });
}
export const planFor = (m: RoleMatch): PhasePlan => packPhases(m.workload);

/** §8.3: the reference profile of someone competent in a role — its descriptor levels, and its tools at the required level. */
export const roleProfile = (role: RefRole): UserSkillLevel[] => [
  ...role.descriptorLevels,
  ...role.requirements.filter((q) => q.kind === "software").map((q) => ({ id: q.id, level: WEIGHTS.software.requiredLevel })),
];

/** What moving between two roles leaves to learn, assuming competence in the first. */
export function moveWorkload(from: RefRole, to: RefRole, weeklyHours: number): WorkloadResult | null {
  if (to.requirements.length === 0) return null;
  const fit = computeFit({ requirements: to.requirements, userLevels: roleProfile(from), neighbors: [], hasConfirmedMappedPriorRole: true, confirmedDescriptorEvidenceCount: 0 });
  return fit.kind === "scored" ? workloadFor(to.requirements, fit.fit, weeklyHours) : null;
}

/**
 * Compares the person's skills with skills confirmed from a job description. A posting rarely states a level, so every
 * requirement is assumed to need a working level (0.50) and equal weight. This is a gap report, not an Opportunity score.
 */
export function compareJob(ctx: MatchContext, ids: readonly string[]) {
  const requirements = [...new Set(ids)].flatMap((id): RefRole["requirements"] => {
    const skill = ctx.ref.skills.get(id);
    return skill ? [{ id, kind: skill.category === "software" ? "software" : "descriptor", category: skill.category, weight: 0.5, requiredLevel: WEIGHTS.software.requiredLevel, sourceRefs: ["pasted-job"] }] : [];
  });
  if (requirements.length === 0) return null;
  const fit = computeFit({ requirements, userLevels: ctx.levels, neighbors: [], hasConfirmedMappedPriorRole: ctx.profile.roles.length > 0, confirmedDescriptorEvidenceCount: 0 });
  if (fit.kind === "unscorable") return null;
  return { requirements, coverages: fit.fit.coverages, workload: workloadFor(requirements, fit.fit, ctx.profile.weeklyHours) };
}
