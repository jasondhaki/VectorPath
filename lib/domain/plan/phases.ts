import type { WorkloadBreakdown } from "@/types/scoring";
import { cmp } from "../scoring/requirements";
import { WEIGHTS } from "../scoring/weights";
import type { PrerequisiteEdge } from "./prerequisites";
import type { PlanItem, WorkloadResult } from "./workload";

// §8.1 phase packing, first-twelve display and estimated learning completion date. Pure; the start date is injected.

const EPS = 1e-9;

/** PROVISIONAL (domain-local until U24 locks the plan DTO). A stable slice of one work unit inside one phase. */
export interface PhaseSegment {
  /** Stable key `${unitKey}#${segment}` for progress tracking. */
  key: string;
  /** `resource:<id>` (counted once even when it serves several items) or `uncovered:<requirementId>`. */
  unitKey: string;
  segment: number;
  hours: number;
  requirementIds: string[];
}

/** PROVISIONAL. */
export interface Phase {
  index: number;
  hours: number;
  /** hours / weekly hours, unrounded. */
  weeks: number;
  segments: PhaseSegment[];
}

/** PROVISIONAL. */
export interface PhasePlan {
  phases: Phase[];
  /** Equals workload.totalHours: every gap is scheduled. */
  scheduledHours: number;
  /**
   * Unit keys scheduled before all their prerequisite units because a shared resource (counted once) made strict
   * prerequisite order impossible. Reported, not hidden; U24 must surface them (lead decision on U16 F4).
   */
  orderConflicts: string[];
}

interface WorkUnit {
  key: string;
  hours: number;
  requirementIds: string[];
  firstIndex: number;
}

function workUnits(items: readonly PlanItem[], workload: WorkloadBreakdown): WorkUnit[] {
  const units = new Map<string, WorkUnit>();
  items.forEach((it, index) => {
    const key = it.resourceId === null ? `uncovered:${it.requirementId}` : `resource:${it.resourceId}`;
    const prev = units.get(key);
    if (prev) {
      prev.requirementIds.push(it.requirementId);
      return;
    }
    const hours =
      it.resourceId === null
        ? workload.uncoveredItems.find((u) => u.requirementId === it.requirementId)?.hours
        : workload.resourceItems.find((r) => r.resourceId === it.resourceId)?.hours;
    if (hours === undefined) throw new RangeError(`no workload entry for ${key}`);
    units.set(key, { key, hours, requirementIds: [it.requirementId], firstIndex: index });
  });
  return [...units.values()];
}

/**
 * Order units so a prerequisite's unit precedes its dependents' units (Kahn over the unit graph, ties by first plan
 * position). A shared resource can make that impossible; then the earliest remaining unit goes first and the
 * conflict is reported.
 */
function orderUnits(units: WorkUnit[], edges: readonly PrerequisiteEdge[]): { order: WorkUnit[]; conflicts: string[] } {
  const unitOf = new Map<string, WorkUnit>();
  for (const u of units) for (const id of u.requirementIds) unitOf.set(id, u);
  const after = new Map<WorkUnit, Set<WorkUnit>>(units.map((u) => [u, new Set()]));
  for (const e of edges) {
    const a = unitOf.get(e.prerequisiteId);
    const b = unitOf.get(e.dependentId);
    if (a && b && a !== b) after.get(b)?.add(a);
  }
  const done = new Set<WorkUnit>();
  const order: WorkUnit[] = [];
  const conflicts: string[] = [];
  const byPosition = (a: WorkUnit, b: WorkUnit) => a.firstIndex - b.firstIndex || cmp(a.key, b.key);
  while (order.length < units.length) {
    const remaining = units.filter((u) => !done.has(u)).sort(byPosition);
    const ready = remaining.find((u) => [...(after.get(u) ?? [])].every((p) => done.has(p)));
    const next = ready ?? remaining[0];
    if (!next) break;
    if (!ready) conflicts.push(next.key);
    done.add(next);
    order.push(next);
  }
  return { order, conflicts };
}

/**
 * Pack units sequentially into phases of at most 3 weeks of the user's hours and at most 4 active units, splitting
 * an oversized unit into stable segments. No phase exceeds weeks × weekly hours.
 */
export function packPhases(result: WorkloadResult): PhasePlan {
  const { workload } = result;
  const capacity = WEIGHTS.plan.phaseMaxWeeks * workload.weeklyHours;
  const { order, conflicts } = orderUnits(workUnits(result.items, workload), result.edges);
  const phases: Phase[] = [];
  let current: Phase = { index: 0, hours: 0, weeks: 0, segments: [] };
  const close = () => {
    if (current.segments.length === 0) return;
    current.weeks = current.hours / workload.weeklyHours;
    phases.push(current);
    current = { index: phases.length, hours: 0, weeks: 0, segments: [] };
  };
  for (const u of order) {
    let remaining = u.hours;
    let segment = 0;
    while (remaining > EPS) {
      if (current.hours >= capacity - EPS || current.segments.length >= WEIGHTS.plan.phaseMaxActiveItems) close();
      const take = Math.min(remaining, capacity - current.hours);
      current.segments.push({ key: `${u.key}#${segment}`, unitKey: u.key, segment, hours: take, requirementIds: [...u.requirementIds].sort(cmp) });
      current.hours += take;
      remaining -= take;
      segment++;
    }
  }
  close();
  const scheduledHours = phases.reduce((s, p) => s + p.hours, 0);
  return { phases, scheduledHours, orderConflicts: conflicts };
}

/** First N priority items for default display (priority desc, ID); the full list and total hours are unchanged. */
export function displayItems(items: readonly PlanItem[], expanded = false): { shown: PlanItem[]; hiddenCount: number } {
  const sorted = [...items].sort((a, b) => b.priority - a.priority || cmp(a.requirementId, b.requirementId));
  const shown = expanded ? sorted : sorted.slice(0, WEIGHTS.plan.displayFirst);
  return { shown, hiddenCount: items.length - shown.length };
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Estimated LEARNING completion (not job readiness or placement): start + ceil(total hours / weekly hours) × 7 days,
 * in UTC date-only arithmetic. The start date is supplied by the caller (injected clock).
 */
export function estimatedLearningCompletion(startDate: string, totalHours: number, weeklyHours: number): string {
  const m = DATE.exec(startDate);
  if (!m) throw new RangeError(`invalid start date ${startDate}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const start = Date.UTC(y, mo - 1, d);
  const check = new Date(start);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) throw new RangeError(`invalid start date ${startDate}`);
  if (!Number.isFinite(totalHours) || totalHours < 0) throw new RangeError("total hours must be ≥ 0");
  if (!Number.isFinite(weeklyHours) || weeklyHours <= 0) throw new RangeError("weekly hours must be > 0");
  const weeks = Math.ceil(totalHours / weeklyHours - EPS);
  return new Date(start + weeks * 7 * 86_400_000).toISOString().slice(0, 10);
}
