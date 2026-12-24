import { describe, expect, it } from "vitest";
import type { RequirementCoverage, ScoredRequirement } from "@/types/scoring";
import { displayItems, estimatedLearningCompletion, packPhases } from "@/lib/domain/plan/phases";
import { computeWorkload, type CatalogResource, type WorkloadInput } from "@/lib/domain/plan/workload";

// Synthetic test vectors only (architecture §8.1).

const req = (id: string, weight = 1): ScoredRequirement => ({ id, kind: "descriptor", category: "knowledge", weight, requiredLevel: 0.5, sourceRefs: ["synthetic"] });
const cov = (requirementId: string, effective = 0): RequirementCoverage => ({
  requirementId,
  direct: effective,
  neighbor: 0,
  effective,
  state: "to-build",
  neighborVia: null,
});
const res = (id: string, hours: number, ...ids: string[]): CatalogResource => ({ id, hours, covers: ids.map((requirementId) => ({ requirementId, level: 1 })) });
const run = (over: Partial<WorkloadInput>) =>
  computeWorkload({ requirements: [], coverages: [], knownItems: [], extraCoverage: [], edges: [], resources: [], ...over });

describe("§8.1 phase packing", () => {
  it("splits an oversized resource into stable segments, never exceeding 3 weeks × weekly hours per phase", () => {
    const out = run({ requirements: [req("onet:a")], coverages: [cov("onet:a")], resources: [res("big", 100, "onet:a")], weeklyHours: 8 });
    const plan = packPhases(out);
    expect(plan.phases.map((p) => p.hours)).toEqual([24, 24, 24, 24, 4]);
    expect(plan.phases.every((p) => p.weeks <= 3)).toBe(true);
    expect(plan.phases.flatMap((p) => p.segments.map((s) => s.key))).toEqual(["resource:big#0", "resource:big#1", "resource:big#2", "resource:big#3", "resource:big#4"]);
    expect(plan.scheduledHours).toBe(out.workload.totalHours);
  });

  it("allows at most four active units per phase", () => {
    const ids = ["onet:a", "onet:b", "onet:c", "onet:d", "onet:e"];
    const out = run({ requirements: ids.map((i) => req(i)), coverages: ids.map((i) => cov(i, 0.8)), weeklyHours: 40 });
    // each uncovered knowledge item: 30 × 0.2 = 6 hours; capacity 120 would fit all five, the 4-unit cap splits them.
    const plan = packPhases(out);
    expect(plan.phases.map((p) => p.segments.length)).toEqual([4, 1]);
  });

  it("schedules a shared resource once and keeps prerequisites before dependents", () => {
    const out = run({
      requirements: [req("onet:a", 1), req("onet:b", 0.2)],
      coverages: [cov("onet:a"), cov("onet:b")],
      knownItems: [{ id: "onet:p", category: "essential", requiredLevel: 0.5 }],
      edges: [{ prerequisiteId: "onet:p", dependentId: "onet:a", origin: "manual", confidence: 1 }],
      resources: [res("shared", 10, "onet:a", "onet:b"), res("pre", 5, "onet:p")],
    });
    const plan = packPhases(out);
    const units = plan.phases.flatMap((p) => p.segments.map((s) => s.unitKey));
    expect(units).toEqual(["resource:pre", "resource:shared"]);
    expect(plan.orderConflicts).toEqual([]);
    expect(plan.scheduledHours).toBe(15);
  });

  it("reports (does not hide) an order conflict created by a shared resource", () => {
    // shared serves A (before P) and D (after P): P → D, and A → P, so the shared unit cannot satisfy both.
    const out = run({
      requirements: [req("onet:a"), req("onet:d"), req("onet:p")],
      coverages: [cov("onet:a"), cov("onet:d"), cov("onet:p")],
      edges: [
        { prerequisiteId: "onet:a", dependentId: "onet:p", origin: "manual", confidence: 1 },
        { prerequisiteId: "onet:p", dependentId: "onet:d", origin: "manual", confidence: 1 },
      ],
      resources: [res("shared", 10, "onet:a", "onet:d"), res("solo", 4, "onet:p")],
    });
    const plan = packPhases(out);
    expect(plan.orderConflicts).toHaveLength(1);
    expect(plan.scheduledHours).toBe(out.workload.totalHours);
  });

  it("produces no phases for an empty plan", () => {
    expect(packPhases(run({})).phases).toEqual([]);
  });
});

describe("§8.1 display keeps all gaps in the total", () => {
  it("shows the first twelve priority items but total hours include all", () => {
    const ids = Array.from({ length: 15 }, (_, i) => `onet:g${String(i).padStart(2, "0")}`);
    const out = run({ requirements: ids.map((id, i) => req(id, 1 - i * 0.01)), coverages: ids.map((i) => cov(i)) });
    const { shown, hiddenCount } = displayItems(out.items);
    expect(shown).toHaveLength(12);
    expect(hiddenCount).toBe(3);
    expect(shown[0]?.requirementId).toBe("onet:g00");
    expect(out.workload.totalHours).toBe(15 * 30);
    expect(displayItems(out.items, true).shown).toHaveLength(15);
    expect(packPhases(out).scheduledHours).toBeCloseTo(450, 9);
  });
});

describe("estimated learning completion (UTC date-only)", () => {
  it("adds ceil(H / weekly) weeks to the injected start date", () => {
    expect(estimatedLearningCompletion("2026-10-21", 96, 8)).toBe("2027-01-13");
    expect(estimatedLearningCompletion("2026-10-21", 97, 8)).toBe("2027-01-20");
    expect(estimatedLearningCompletion("2026-10-21", 0, 8)).toBe("2026-10-21");
  });
  it("crosses month, year and leap-day boundaries", () => {
    expect(estimatedLearningCompletion("2028-02-22", 8, 8)).toBe("2028-02-29");
    expect(estimatedLearningCompletion("2026-12-28", 1, 40)).toBe("2027-01-04");
  });
  it("is not pushed a week by floating-point noise", () => {
    expect(estimatedLearningCompletion("2026-01-01", 0.1 + 0.2, 0.3)).toBe("2026-01-08");
  });
  it("rejects invalid dates and hours", () => {
    expect(() => estimatedLearningCompletion("2026-02-30", 1, 8)).toThrow(RangeError);
    expect(() => estimatedLearningCompletion("2026-10-21", -1, 8)).toThrow(RangeError);
    expect(() => estimatedLearningCompletion("2026-10-21", 1, 0)).toThrow(RangeError);
  });
});

describe("U16 review fixes", () => {
  const ids = ["onet:a", "onet:b", "onet:c", "onet:d", "onet:e", "onet:f"];
  const hours = [10, 30, 1, 1, 1, 3];
  const mixed = (): WorkloadInput => ({
    requirements: ids.map((id, i) => req(id, 1 - i * 0.1)),
    coverages: ids.map((id) => cov(id)),
    knownItems: [],
    extraCoverage: [],
    edges: [],
    resources: ids.map((id, i) => res(`r${id.slice(-1).toUpperCase()}`, hours[i] ?? 1, id)),
    weeklyHours: 8,
  });

  it("F14: oversized unit starting in a partly filled phase, then the 4-unit cap with a split continuation", () => {
    const plan = packPhases(computeWorkload(mixed()));
    expect(plan.phases.map((p) => p.hours)).toEqual([24, 19, 3]);
    expect(plan.phases.map((p) => p.segments.map((s) => `${s.key}:${s.hours}`))).toEqual([
      ["resource:rA#0:10", "resource:rB#0:14"],
      ["resource:rB#1:16", "resource:rC#0:1", "resource:rD#0:1", "resource:rE#0:1"],
      ["resource:rF#0:3"],
    ]);
  });

  it("F2: computeWorkload and packPhases are identical across shuffled inputs", () => {
    const base: WorkloadInput = {
      requirements: [req("onet:a", 0.9), req("onet:b", 0.5), req("onet:c", 0.7), req("onet:d", 0.7)],
      coverages: [cov("onet:a", 0.2), cov("onet:b", 0.5), cov("onet:c"), cov("onet:d", 0.95)],
      knownItems: [
        { id: "onet:p", category: "essential", requiredLevel: 0.5 },
        { id: "onet:q", category: "knowledge", requiredLevel: 0.6 },
      ],
      extraCoverage: [{ id: "onet:q", effective: 0.3 }],
      edges: [
        { prerequisiteId: "onet:p", dependentId: "onet:a", origin: "manual", confidence: 1 },
        { prerequisiteId: "onet:q", dependentId: "onet:p", origin: "suggested", confidence: 0.6 },
        { prerequisiteId: "onet:a", dependentId: "onet:q", origin: "suggested", confidence: 0.2 },
        { prerequisiteId: "onet:ghost", dependentId: "onet:c", origin: "suggested", confidence: 0.5 },
        { prerequisiteId: "onet:zzz", dependentId: "onet:b", origin: "suggested", confidence: 0.5 },
      ],
      resources: [res("r1", 30, "onet:a", "onet:c"), res("r2", 30, "onet:a"), res("r3", 50, "onet:b", "onet:q"), res("r4", 2, "onet:p")],
      weeklyHours: 5,
    };
    const rev = <T,>(xs: readonly T[]) => [...xs].reverse();
    const rotate = <T,>(xs: readonly T[]) => [...xs.slice(1), ...xs.slice(0, 1)];
    const variants: WorkloadInput[] = [
      { ...base, requirements: rev(base.requirements), coverages: rev(base.coverages), knownItems: rev(base.knownItems), edges: rev(base.edges), resources: rev(base.resources) },
      { ...base, requirements: rotate(base.requirements), coverages: rotate(base.coverages), edges: rotate(base.edges), resources: rotate(base.resources) },
    ];
    const expected = computeWorkload(base);
    expect(expected.removedSuggestedEdges).toHaveLength(1);
    expect(expected.droppedInvalidSuggestedEdges).toHaveLength(2);
    for (const v of variants) {
      const out = computeWorkload(v);
      expect(out).toEqual(expected);
      expect(packPhases(out)).toEqual(packPhases(expected));
    }
  });
});
