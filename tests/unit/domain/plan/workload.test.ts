import { describe, expect, it } from "vitest";
import scoring from "@/tests/fixtures/contracts/scoring.example.json";
import { ScoredRequirementSchema, WorkloadBreakdownSchema, type RequirementCoverage, type ScoredRequirement } from "@/types/scoring";
import { computeFit } from "@/lib/domain/scoring/fit";
import { computeReach } from "@/lib/domain/scoring/reach";
import {
  PrerequisiteCycleError,
  findCycle,
  normalizeEdges,
  resolveCycles,
  topologicalOrder,
  type PrerequisiteEdge,
} from "@/lib/domain/plan/prerequisites";
import { computeWorkload, resolveWeeklyHours, type CatalogResource, type WorkloadInput } from "@/lib/domain/plan/workload";

// Synthetic test vectors only (architecture §7.3, §8.1).

const req = (id: string, category: ScoredRequirement["category"] = "essential", weight = 1, requiredLevel = 0.5): ScoredRequirement => ({
  id,
  kind: category === "software" ? "software" : "descriptor",
  category,
  weight,
  requiredLevel,
  sourceRefs: [`synthetic:${id}`],
});
const cov = (requirementId: string, effective: number): RequirementCoverage => ({
  requirementId,
  direct: effective,
  neighbor: 0,
  effective,
  state: effective >= 0.9 ? "have" : effective >= 0.4 ? "partial" : "to-build",
  neighborVia: null,
});
const edge = (prerequisiteId: string, dependentId: string, origin: PrerequisiteEdge["origin"] = "manual", confidence = 1): PrerequisiteEdge => ({
  prerequisiteId,
  dependentId,
  origin,
  confidence,
});
const res = (id: string, hours: number, ...covers: [string, number][]): CatalogResource => ({
  id,
  hours,
  covers: covers.map(([requirementId, level]) => ({ requirementId, level })),
});
const input = (over: Partial<WorkloadInput>): WorkloadInput => ({
  requirements: [],
  coverages: [],
  knownItems: [],
  extraCoverage: [],
  edges: [],
  resources: [],
  ...over,
});

describe("§7.3 locked contract example", () => {
  it("reproduces scoring.example.json's workload (H 96, W 12) from Fit coverage and an unmet prerequisite", () => {
    const requirement = ScoredRequirementSchema.parse(scoring.requirement);
    const fit = computeFit({
      requirements: [requirement],
      userLevels: [{ id: requirement.id, level: 0.384 }],
      neighbors: [],
      hasConfirmedMappedPriorRole: true,
      confirmedDescriptorEvidenceCount: 0,
    });
    if (fit.kind !== "scored") throw new Error("expected scored");
    const out = computeWorkload({
      requirements: [requirement],
      coverages: fit.fit.coverages,
      knownItems: [{ id: "onet:2.B.1.a", category: "transferable", requiredLevel: 0.5 }],
      extraCoverage: [],
      edges: [edge("onet:2.B.1.a", requirement.id)],
      resources: [res("res-001", 225, [requirement.id, 0.7])],
    });
    const { _note, ...expected } = scoring.workload;
    expect(_note).toBeTypeOf("string");
    expect(WorkloadBreakdownSchema.parse(out.workload)).toEqual(expected);
    // Reach consumes it unchanged (U14 contract).
    expect(computeReach({ workload: out.workload, targetZone: null, userZone: null }).reach).toBe(0.5);
    expect(out.items.map((i) => i.requirementId)).toEqual(["onet:2.B.1.a", requirement.id]);
    expect(out.items[0]).toMatchObject({ critical: true, isRoleGap: false, residual: 1, resourceId: null });
  });
});

describe("§7.3 gap closure and unique-resource workload", () => {
  it("counts a resource serving several gaps once, at the MAXIMUM residual", () => {
    const out = computeWorkload(
      input({
        requirements: [req("onet:a"), req("onet:b"), req("onet:c")],
        coverages: [cov("onet:a", 0.5), cov("onet:b", 0.2), cov("onet:c", 0.3)],
        resources: [res("r-shared", 40, ["onet:a", 1], ["onet:b", 1]), res("r-c", 10, ["onet:c", 1])],
      }),
    );
    expect(out.workload.resourceItems).toEqual([
      { resourceId: "r-c", resourceHours: 10, residual: 0.7, hours: 7, servesRequirementIds: ["onet:c"] },
      { resourceId: "r-shared", resourceHours: 40, residual: 0.8, hours: 32, servesRequirementIds: ["onet:a", "onet:b"] },
    ]);
    expect(out.workload.totalHours).toBeCloseTo(39, 12);
  });
  it("excludes requirements already covered (c ≥ 0.90) and stops at met prerequisites", () => {
    const out = computeWorkload(
      input({
        requirements: [req("onet:a"), req("onet:have")],
        coverages: [cov("onet:a", 0), cov("onet:have", 0.9)],
        knownItems: [
          { id: "onet:p-met", category: "knowledge", requiredLevel: 0.5 },
          { id: "onet:p-deep", category: "knowledge", requiredLevel: 0.5 },
        ],
        extraCoverage: [{ id: "onet:p-met", effective: 0.95 }],
        edges: [edge("onet:p-met", "onet:a"), edge("onet:p-deep", "onet:p-met")],
      }),
    );
    expect(out.items.map((i) => i.requirementId)).toEqual(["onet:a"]);
  });
  it("includes unmet TRANSITIVE prerequisites, deduplicated, before their dependents", () => {
    const out = computeWorkload(
      input({
        requirements: [req("onet:a"), req("onet:b")],
        coverages: [cov("onet:a", 0), cov("onet:b", 0)],
        knownItems: [
          { id: "onet:p1", category: "knowledge", requiredLevel: 0.4 },
          { id: "onet:p2", category: "knowledge", requiredLevel: 0.6 },
        ],
        edges: [edge("onet:p1", "onet:a"), edge("onet:p1", "onet:b"), edge("onet:p2", "onet:p1")],
      }),
    );
    expect(out.items.map((i) => i.requirementId)).toEqual(["onet:p2", "onet:p1", "onet:a", "onet:b"]);
    expect(out.workload.uncoveredItems.map((u) => [u.requirementId, u.hours])).toEqual([
      ["onet:a", 15],
      ["onet:b", 15],
      ["onet:p1", 30],
      ["onet:p2", 30],
    ]);
    expect(out.workload.totalHours).toBe(90);
  });
  it("keeps the highest required level when a prerequisite is also a role requirement, for resource eligibility", () => {
    const out = computeWorkload(
      input({
        requirements: [req("onet:a"), req("onet:p", "knowledge", 1, 0.4)],
        coverages: [cov("onet:a", 0), cov("onet:p", 0)],
        knownItems: [{ id: "onet:p", category: "knowledge", requiredLevel: 0.8 }],
        edges: [edge("onet:p", "onet:a")],
        resources: [res("r-low", 5, ["onet:p", 0.5]), res("r-high", 9, ["onet:p", 0.9])],
      }),
    );
    expect(out.items.find((i) => i.requirementId === "onet:p")).toMatchObject({ requiredLevel: 0.8, resourceId: "r-high" });
  });
  it("selects the lowest-hours eligible resource, ties by resource ID; under-level resources are not eligible", () => {
    const out = computeWorkload(
      input({
        requirements: [req("onet:a", "essential", 1, 0.6)],
        coverages: [cov("onet:a", 0)],
        resources: [res("r-z", 10, ["onet:a", 0.6]), res("r-b", 10, ["onet:a", 0.6]), res("r-cheap", 2, ["onet:a", 0.5])],
      }),
    );
    expect(out.items[0]?.resourceId).toBe("r-b");
  });
  it("uses default hours × residual for uncovered requirements in every category (empty catalog)", () => {
    const out = computeWorkload(
      input({
        requirements: [req("onet:e"), req("onet:t", "transferable"), req("onet:k", "knowledge"), req("onet-sw:s", "software")],
        coverages: [cov("onet:e", 0), cov("onet:t", 0.5), cov("onet:k", 0), cov("onet-sw:s", 0.25)],
      }),
    );
    expect(Object.fromEntries(out.workload.uncoveredItems.map((u) => [u.requirementId, [u.defaultHours, u.hours]]))).toEqual({
      "onet:e": [15, 15],
      "onet:t": [15, 7.5],
      "onet:k": [30, 30],
      "onet-sw:s": [20, 15],
    });
    expect(out.workload).toMatchObject({ totalHours: 67.5, weeklyHours: 8, weeks: 67.5 / 8, resourceItems: [] });
  });
  it("produces zero workload when there are no gaps", () => {
    const out = computeWorkload(input({ requirements: [req("onet:a")], coverages: [cov("onet:a", 1)] }));
    expect(out.workload).toEqual({ totalHours: 0, weeklyHours: 8, weeks: 0, resourceItems: [], uncoveredItems: [] });
  });
  it("orders by priority w × (1 − c), then category preference, then ID, with prerequisites inheriting priority", () => {
    const out = computeWorkload(
      input({
        requirements: [req("onet-sw:z", "software", 1), req("onet:k", "knowledge", 0.5), req("onet:e", "essential", 0.5), req("onet:hi", "essential", 0.5)],
        coverages: [cov("onet-sw:z", 0), cov("onet:k", 0), cov("onet:e", 0), cov("onet:hi", 0.5)],
        knownItems: [{ id: "onet:pre", category: "knowledge", requiredLevel: 0.5 }],
        edges: [edge("onet:pre", "onet-sw:z")],
      }),
    );
    expect(out.items.map((i) => [i.requirementId, i.priority])).toEqual([
      ["onet:pre", 1],
      ["onet-sw:z", 1],
      ["onet:e", 0.5],
      ["onet:k", 0.5],
      ["onet:hi", 0.25],
    ]);
  });
});

describe("weekly hours", () => {
  it("defaults to 8 and accepts 1–40", () => {
    expect(resolveWeeklyHours(undefined)).toBe(8);
    expect(resolveWeeklyHours(1)).toBe(1);
    expect(resolveWeeklyHours(40)).toBe(40);
  });
  it.each([0, 0.5, 41, Number.NaN])("rejects %s", (h) => {
    expect(() => resolveWeeklyHours(h)).toThrow(RangeError);
  });
  it("changing weekly hours changes W but not H", () => {
    const base = input({ requirements: [req("onet:k", "knowledge")], coverages: [cov("onet:k", 0)] });
    const a = computeWorkload({ ...base, weeklyHours: 10 }).workload;
    const b = computeWorkload({ ...base, weeklyHours: 3 }).workload;
    expect([a.totalHours, a.weeks, b.totalHours, b.weeks]).toEqual([30, 3, 30, 10]);
  });
});

describe("§8.1 prerequisite DAG validation and cycle policy", () => {
  it("throws PrerequisiteCycleError on a cycle of manual edges", () => {
    const edges = [edge("onet:a", "onet:b"), edge("onet:b", "onet:c"), edge("onet:c", "onet:a")];
    expect(() => resolveCycles(edges)).toThrow(PrerequisiteCycleError);
    expect(() =>
      computeWorkload(input({ requirements: [req("onet:a"), req("onet:b"), req("onet:c")], coverages: [cov("onet:a", 0), cov("onet:b", 0), cov("onet:c", 0)], edges })),
    ).toThrow(PrerequisiteCycleError);
  });
  it("throws on a manual self-loop", () => {
    expect(() => resolveCycles([edge("onet:a", "onet:a")])).toThrow(PrerequisiteCycleError);
  });
  it("removes the lowest-confidence suggested edge in a cycle, ties by key", () => {
    const { edges, removed } = resolveCycles([
      edge("onet:a", "onet:b"),
      edge("onet:b", "onet:c", "suggested", 0.4),
      edge("onet:c", "onet:a", "suggested", 0.4),
    ]);
    expect(removed.map((e) => `${e.prerequisiteId}->${e.dependentId}`)).toEqual(["onet:b->onet:c"]);
    expect(findCycle(edges)).toBeNull();
  });
  it("prefers removing the lower-confidence suggested edge", () => {
    const { removed } = resolveCycles([edge("onet:a", "onet:b", "suggested", 0.9), edge("onet:b", "onet:a", "suggested", 0.2)]);
    expect(removed).toHaveLength(1);
    expect(removed[0]).toMatchObject({ prerequisiteId: "onet:b", confidence: 0.2 });
  });
  it("merges duplicate edges (manual wins) and validates confidence", () => {
    expect(normalizeEdges([edge("onet:a", "onet:b", "suggested", 0.3), edge("onet:a", "onet:b", "manual", 0.1)])).toEqual([edge("onet:a", "onet:b", "manual", 0.3)]);
    expect(() => normalizeEdges([edge("onet:a", "onet:b", "suggested", 2)])).toThrow(RangeError);
  });
  it("rejects a manual edge with an unknown endpoint and drops a suggested one", () => {
    const base = { requirements: [req("onet:a")], coverages: [cov("onet:a", 0)] };
    expect(() => computeWorkload(input({ ...base, edges: [edge("onet:ghost", "onet:a")] }))).toThrow(RangeError);
    const out = computeWorkload(input({ ...base, edges: [edge("onet:ghost", "onet:a", "suggested", 0.5)] }));
    expect(out.droppedInvalidSuggestedEdges).toHaveLength(1);
    expect(out.items.map((i) => i.requirementId)).toEqual(["onet:a"]);
  });
  it("topologicalOrder is input-order independent and rejects cycles", () => {
    const edges = [edge("onet:a", "onet:c"), edge("onet:b", "onet:c")];
    const r = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
    expect(topologicalOrder(["onet:c", "onet:b", "onet:a"], edges, r)).toEqual(["onet:a", "onet:b", "onet:c"]);
    expect(() => topologicalOrder(["onet:a", "onet:b"], [edge("onet:a", "onet:b"), edge("onet:b", "onet:a")], r)).toThrow(RangeError);
  });
});

describe("input guards", () => {
  it("rejects missing coverage, non-positive resource hours, duplicate resources and out-of-range coverage", () => {
    expect(() => computeWorkload(input({ requirements: [req("onet:a")] }))).toThrow(RangeError);
    const base = { requirements: [req("onet:a")], coverages: [cov("onet:a", 0)] };
    expect(() => computeWorkload(input({ ...base, resources: [res("r", 0, ["onet:a", 1])] }))).toThrow(RangeError);
    expect(() => computeWorkload(input({ ...base, resources: [res("r", 1, ["onet:a", 1]), res("r", 2, ["onet:a", 1])] }))).toThrow(RangeError);
    expect(() => computeWorkload(input({ ...base, extraCoverage: [{ id: "onet:x", effective: 1.5 }] }))).toThrow(RangeError);
  });
});

describe("U16 review fixes (workload)", () => {
  it("F1: duplicate coverage IDs throw instead of picking an order-dependent winner", () => {
    const base = { requirements: [req("onet:a")] };
    expect(() => computeWorkload(input({ ...base, coverages: [cov("onet:a", 0), cov("onet:a", 0.5)] }))).toThrow(RangeError);
    expect(() =>
      computeWorkload(input({ ...base, coverages: [cov("onet:a", 0)], extraCoverage: [{ id: "onet:x", effective: 0 }, { id: "onet:x", effective: 1 }] })),
    ).toThrow(RangeError);
    expect(() => computeWorkload(input({ ...base, coverages: [cov("onet:a", 0)], extraCoverage: [{ id: "onet:a", effective: 1 }] }))).toThrow(RangeError);
  });
  it("F14: resolves a suggested cycle inside computeWorkload", () => {
    const out = computeWorkload(
      input({
        requirements: [req("onet:a"), req("onet:b")],
        coverages: [cov("onet:a", 0), cov("onet:b", 0)],
        edges: [edge("onet:a", "onet:b"), edge("onet:b", "onet:a", "suggested", 0.3)],
      }),
    );
    expect(out.removedSuggestedEdges).toEqual([edge("onet:b", "onet:a", "suggested", 0.3)]);
    expect(out.items.map((i) => i.requirementId)).toEqual(["onet:a", "onet:b"]);
    expect(out.edges).toEqual([edge("onet:a", "onet:b")]);
  });
});
