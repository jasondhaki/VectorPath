import type { RequirementCategory, RequirementCoverage, ScoredRequirement, WorkloadBreakdown } from "@/types/scoring";
import { cmp } from "../scoring/requirements";
import { WEIGHTS, clamp01 } from "../scoring/weights";
import { edgeKey, resolveCycles, topologicalOrder, type PrerequisiteEdge } from "./prerequisites";

// §7.3 the ONE workload estimator for Reach, plans and paths (D05). Pure and unrounded.
// Labelled workload heuristic — not validated learning science, not hiring readiness.

/** PROVISIONAL (domain-local until U24 locks the plan DTO). A canonical item a prerequisite may introduce. */
export interface KnownItem {
  id: string;
  category: RequirementCategory;
  /** Required level in (0,1] used for resource eligibility. */
  requiredLevel: number;
}

/** PROVISIONAL. A vetted, eligible catalog resource (the caller filters free-access/link status). */
export interface CatalogResource {
  id: string;
  hours: number;
  covers: readonly { requirementId: string; level: number }[];
}

/** PROVISIONAL. */
export interface WorkloadInput {
  /** The role's scored requirements and their Fit coverages (same effective coverage as Fit). */
  requirements: readonly ScoredRequirement[];
  coverages: readonly RequirementCoverage[];
  /** Canonical items outside the role that prerequisites may introduce. */
  knownItems: readonly KnownItem[];
  /** Effective coverage evidence for non-role items; absent → no evidence → residual 1. */
  extraCoverage: readonly { id: string; effective: number }[];
  edges: readonly PrerequisiteEdge[];
  resources: readonly CatalogResource[];
  /** 1–40; default 8. */
  weeklyHours?: number;
}

/** PROVISIONAL. One gap or unmet prerequisite, in topological plan order. */
export interface PlanItem {
  requirementId: string;
  category: RequirementCategory;
  requiredLevel: number;
  effective: number;
  residual: number;
  /** §8.1 w × (1 − c); a prerequisite inherits the highest priority of the items depending on it. */
  priority: number;
  isRoleGap: boolean;
  /** A prerequisite of at least one other item in the plan (critical through the reviewed DAG). */
  critical: boolean;
  /** Selected resource, or null = uncovered (default estimated hours). */
  resourceId: string | null;
}

/** PROVISIONAL. */
export interface WorkloadResult {
  workload: WorkloadBreakdown;
  /** Every gap and unmet prerequisite in topological order (never truncated). */
  items: PlanItem[];
  /** Edges used between plan items (acyclic). */
  edges: PrerequisiteEdge[];
  removedSuggestedEdges: PrerequisiteEdge[];
  droppedInvalidSuggestedEdges: PrerequisiteEdge[];
}

const CATEGORY_ORDER: Record<RequirementCategory, number> = { essential: 0, transferable: 0, knowledge: 1, software: 2 };

export function resolveWeeklyHours(weeklyHours: number | undefined): number {
  const w = WEIGHTS.workload.weeklyHours;
  const h = weeklyHours ?? w.default;
  if (!Number.isFinite(h) || h < w.min || h > w.max) throw new RangeError(`weekly hours must be ${w.min}–${w.max}`);
  return h;
}

const unit = (x: number, what: string) => {
  if (!Number.isFinite(x) || x < 0 || x > 1) throw new RangeError(`${what} must be in [0,1]`);
  return x;
};

export function computeWorkload(input: WorkloadInput): WorkloadResult {
  const weeklyHours = resolveWeeklyHours(input.weeklyHours);
  const W = WEIGHTS.workload;

  // Catalog of identities: role requirements first, then known items (highest required level kept on dedupe).
  const info = new Map<string, { category: RequirementCategory; requiredLevel: number; weight: number | null }>();
  for (const r of input.requirements) {
    if (info.has(r.id)) throw new RangeError(`duplicate requirement ${r.id}`);
    info.set(r.id, { category: r.category, requiredLevel: r.requiredLevel, weight: r.weight });
  }
  for (const k of input.knownItems) {
    if (!(k.requiredLevel > 0 && k.requiredLevel <= 1)) throw new RangeError(`known item ${k.id}: required level must be in (0,1]`);
    const prev = info.get(k.id);
    info.set(k.id, prev ? { ...prev, requiredLevel: Math.max(prev.requiredLevel, k.requiredLevel) } : { ...k, weight: null });
  }
  const coverage = new Map<string, number>();
  // One coverage value per ID across both lists; a duplicate would make the winner depend on input order.
  for (const [id, effective] of [
    ...input.coverages.map((c) => [c.requirementId, c.effective] as const),
    ...input.extraCoverage.map((c) => [c.id, c.effective] as const),
  ]) {
    if (coverage.has(id)) throw new RangeError(`duplicate coverage for ${id}`);
    coverage.set(id, unit(effective, `coverage ${id}`));
  }
  for (const r of input.requirements) if (!coverage.has(r.id)) throw new RangeError(`missing Fit coverage for ${r.id}`);

  // Validate endpoints: an unknown endpoint on a manual edge is a catalog error; on a suggested edge it is dropped.
  const dropped: PrerequisiteEdge[] = [];
  const valid = input.edges.filter((e) => {
    if (info.has(e.prerequisiteId) && info.has(e.dependentId)) return true;
    if (e.origin === "manual") throw new RangeError(`manual prerequisite edge ${edgeKey(e)} has an unknown endpoint`);
    dropped.push(e);
    return false;
  });
  const { edges: dag, removed } = resolveCycles(valid);

  // Closure: all role gaps (c < 0.90) plus unmet transitive prerequisites. A met prerequisite stops the walk.
  const prereqsOf = new Map<string, string[]>();
  for (const e of dag) prereqsOf.set(e.dependentId, [...(prereqsOf.get(e.dependentId) ?? []), e.prerequisiteId]);
  const isGap = (id: string) => (coverage.get(id) ?? 0) < W.gapThreshold;
  const inPlan = new Set<string>();
  const stack = input.requirements.filter((r) => isGap(r.id)).map((r) => r.id);
  while (stack.length > 0) {
    const id = stack.pop();
    if (id === undefined || inPlan.has(id)) continue;
    inPlan.add(id);
    for (const p of prereqsOf.get(id) ?? []) if (isGap(p) && !inPlan.has(p)) stack.push(p);
  }
  const planEdges = dag.filter((e) => inPlan.has(e.prerequisiteId) && inPlan.has(e.dependentId));
  const roleIds = new Set(input.requirements.map((r) => r.id));

  // Priority: own w × residual, then inherited from dependents (memoized over the acyclic plan edges).
  const own = (id: string) => {
    const i = info.get(id);
    return roleIds.has(id) && i !== undefined && i.weight !== null ? i.weight * clamp01(1 - (coverage.get(id) ?? 0)) : 0;
  };
  const dependentsOf = new Map<string, string[]>();
  for (const e of planEdges) dependentsOf.set(e.prerequisiteId, [...(dependentsOf.get(e.prerequisiteId) ?? []), e.dependentId]);
  const memo = new Map<string, number>();
  const priorityOf = (id: string): number => {
    const known = memo.get(id);
    if (known !== undefined) return known;
    const p = Math.max(own(id), ...(dependentsOf.get(id) ?? []).map(priorityOf));
    memo.set(id, p);
    return p;
  };

  const categoryOf = (id: string): RequirementCategory => info.get(id)?.category ?? "essential";
  const rank = (a: string, b: string) =>
    priorityOf(b) - priorityOf(a) || CATEGORY_ORDER[categoryOf(a)] - CATEGORY_ORDER[categoryOf(b)] || cmp(a, b);
  const order = topologicalOrder([...inPlan].sort(cmp), planEdges, rank);

  // Resource selection: lowest-hours eligible resource at the required level; ties by resource ID.
  const resourceIds = new Set<string>();
  for (const r of input.resources) {
    if (resourceIds.has(r.id)) throw new RangeError(`duplicate resource ${r.id}`);
    if (!Number.isFinite(r.hours) || r.hours <= 0) throw new RangeError(`resource ${r.id}: hours must be > 0`);
    resourceIds.add(r.id);
  }
  const selectFor = (id: string, level: number): CatalogResource | null =>
    input.resources
      .filter((r) => r.covers.some((c) => c.requirementId === id && c.level >= level))
      .sort((a, b) => a.hours - b.hours || cmp(a.id, b.id))[0] ?? null;

  const items: PlanItem[] = order.map((id) => {
    const i = info.get(id);
    if (!i) throw new RangeError(`unknown plan item ${id}`);
    const effective = coverage.get(id) ?? 0;
    return {
      requirementId: id,
      category: i.category,
      requiredLevel: i.requiredLevel,
      effective,
      residual: clamp01(1 - effective),
      priority: priorityOf(id),
      isRoleGap: roleIds.has(id),
      critical: dependentsOf.has(id),
      resourceId: selectFor(id, i.requiredLevel)?.id ?? null,
    };
  });

  // Unique resources: hours counted once × the MAXIMUM residual among the items they serve.
  const byResource = new Map<string, { resourceHours: number; residual: number; serves: string[] }>();
  for (const it of items) {
    if (it.resourceId === null) continue;
    const res = input.resources.find((r) => r.id === it.resourceId);
    if (!res) continue;
    const prev = byResource.get(res.id);
    byResource.set(res.id, {
      resourceHours: res.hours,
      residual: Math.max(prev?.residual ?? 0, it.residual),
      serves: [...(prev?.serves ?? []), it.requirementId],
    });
  }
  const resourceItems = [...byResource.entries()]
    .sort(([a], [b]) => cmp(a, b))
    .map(([resourceId, v]) => ({
      resourceId,
      resourceHours: v.resourceHours,
      residual: v.residual,
      hours: v.resourceHours * v.residual,
      servesRequirementIds: [...v.serves].sort(cmp),
    }));
  const uncoveredItems = items
    .filter((it) => it.resourceId === null)
    .sort((a, b) => cmp(a.requirementId, b.requirementId))
    .map((it) => {
      const defaultHours = W.defaultHours[it.category];
      return { requirementId: it.requirementId, category: it.category, defaultHours, residual: it.residual, hours: defaultHours * it.residual };
    });

  const totalHours = resourceItems.reduce((s, r) => s + r.hours, 0) + uncoveredItems.reduce((s, u) => s + u.hours, 0);
  return {
    workload: { totalHours, weeklyHours, weeks: totalHours / weeklyHours, resourceItems, uncoveredItems },
    items,
    edges: planEdges,
    removedSuggestedEdges: removed,
    droppedInvalidSuggestedEdges: [...dropped].sort((a, b) => cmp(edgeKey(a), edgeKey(b))),
  };
}
