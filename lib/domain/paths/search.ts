import type { MatchSet, Profile } from "../match/engine";
import type { Reference, Tier } from "../match/reference";
import { cmp } from "../scoring/requirements";

// §8.3 career paths. At most three edges after You and O*NET's ~20 related roles per occupation keep exhaustive
// simple-path enumeration small, so no k-shortest algorithm is needed.
// ponytail: O(first hops × 20²); switch to Yen's algorithm if hop limit or graph density grows.

export const PATH_LIMITS = { maxEdges: 3, maxWeeks: 104, routes: 3, firstHopMatches: 25, hopOverheadWeeks: 2 } as const;
const BONUS: Record<Tier, number> = { "Primary-Short": 2, "Primary-Long": 1, Supplemental: 0 };

export interface PathHop {
  soc: string;
  /** Learning weeks for this move. First hop: the person's own gaps; later hops assume competence in the previous role. */
  weeks: number;
  /** O*NET relatedness tier, or null when the first hop comes from the person's ranked matches. */
  tier: Tier | null;
}
export interface CareerPath {
  hops: PathHop[];
  target: string;
  /** Sum of learning weeks, without the search's hop overhead. */
  weeks: number;
  cost: number;
  /** Target major group differs from every confirmed role's; null when no current role is known. */
  nonLinear: boolean | null;
}

const hopCost = (weeks: number, tier: Tier | null) => Math.max(1, weeks + PATH_LIMITS.hopOverheadWeeks - (tier ? BONUS[tier] : 0));

function firstHops(ref: Reference, profile: Profile, set: MatchSet, rankedSocs: readonly string[]): PathHop[] {
  const tiers = new Map<string, Tier | null>();
  for (const soc of rankedSocs.slice(0, PATH_LIMITS.firstHopMatches)) tiers.set(soc, null);
  for (const held of profile.roles) {
    for (const r of ref.roles.get(held.soc)?.related ?? []) {
      const prev = tiers.get(r.soc) ?? null;
      if (prev === null || BONUS[r.tier] > BONUS[prev]) tiers.set(r.soc, r.tier);
    }
  }
  const heldSocs = new Set(profile.roles.map((r) => r.soc));
  return [...tiers].flatMap(([soc, tier]) => {
    const m = set.matches.get(soc);
    return m && !heldSocs.has(soc) ? [{ soc, tier, weeks: m.result.reach.weeks }] : [];
  });
}

/** All valid paths to any of `targets`, cheapest first. */
export function enumeratePaths(ref: Reference, profile: Profile, set: MatchSet, rankedSocs: readonly string[], targets: ReadonlySet<string>): CareerPath[] {
  const held = new Set(profile.roles.map((r) => r.soc));
  const heldMajors = new Set(profile.roles.flatMap((r) => ref.roles.get(r.soc)?.majorGroup ?? []));
  const out: CareerPath[] = [];
  const walk = (hops: PathHop[], weeks: number, cost: number) => {
    const last = hops[hops.length - 1];
    const role = last && ref.roles.get(last.soc);
    if (!last || !role || weeks > PATH_LIMITS.maxWeeks) return;
    if (targets.has(last.soc)) {
      out.push({ hops, target: last.soc, weeks, cost, nonLinear: heldMajors.size === 0 ? null : !heldMajors.has(role.majorGroup) });
      return; // a longer path through the target is never the better way to reach it
    }
    if (hops.length >= PATH_LIMITS.maxEdges) return;
    for (const r of role.related) {
      if (held.has(r.soc) || hops.some((h) => h.soc === r.soc) || !ref.roles.get(r.soc)?.requirements.length) continue;
      const w = r.hours / profile.weeklyHours;
      walk([...hops, { soc: r.soc, tier: r.tier, weeks: w }], weeks + w, cost + hopCost(w, r.tier));
    }
  };
  for (const h of firstHops(ref, profile, set, rankedSocs)) walk([h], h.weeks, hopCost(h.weeks, h.tier));
  const key = (p: CareerPath) => p.hops.map((h) => h.soc).join(">");
  return out.sort((a, b) => a.cost - b.cost || a.weeks - b.weeks || cmp(key(a), key(b)));
}

/** Up to three routes: distinct targets first, then further routes to the same targets. */
export function selectRoutes(paths: readonly CareerPath[], limit: number = PATH_LIMITS.routes): CareerPath[] {
  const picked: CareerPath[] = [];
  const seen = new Set<string>();
  for (const p of paths) {
    if (picked.length >= limit) break;
    if (!seen.has(p.target)) { seen.add(p.target); picked.push(p); }
  }
  for (const p of paths) {
    if (picked.length >= limit) break;
    if (!picked.includes(p)) picked.push(p);
  }
  return picked;
}
