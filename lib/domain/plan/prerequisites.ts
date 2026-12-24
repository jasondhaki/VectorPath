import { cmp } from "../scoring/requirements";

// §8.1 reviewed prerequisite DAG: endpoint validation, cycle policy and deterministic topological order. Pure.

/** PROVISIONAL (R3-2-style, domain-local until U24 locks the plan DTO). `prerequisiteId` must be learned before `dependentId`. */
export interface PrerequisiteEdge {
  prerequisiteId: string;
  dependentId: string;
  /** manual = approved reviewed edge; suggested = machine/draft suggestion. */
  origin: "manual" | "suggested";
  /** Review confidence in [0,1]; used only to pick which suggested edge to drop from a cycle. */
  confidence: number;
}

export const edgeKey = (e: PrerequisiteEdge): string => `${e.prerequisiteId}->${e.dependentId}`;

/** A cycle made only of approved manual edges is a catalog error requiring repair, never silently rewritten. */
export class PrerequisiteCycleError extends Error {
  constructor(readonly cycle: readonly string[]) {
    super(`manual prerequisite cycle (catalog error, repair required): ${cycle.join(" -> ")}`);
    this.name = "PrerequisiteCycleError";
  }
}

/** Merge duplicate edges by key: manual wins over suggested; highest confidence kept. Sorted by key. */
export function normalizeEdges(edges: readonly PrerequisiteEdge[]): PrerequisiteEdge[] {
  const byKey = new Map<string, PrerequisiteEdge>();
  for (const e of edges) {
    if (!Number.isFinite(e.confidence) || e.confidence < 0 || e.confidence > 1) throw new RangeError(`edge ${edgeKey(e)}: confidence must be in [0,1]`);
    const prev = byKey.get(edgeKey(e));
    if (!prev) byKey.set(edgeKey(e), { ...e });
    else
      byKey.set(edgeKey(e), {
        ...prev,
        origin: prev.origin === "manual" || e.origin === "manual" ? "manual" : "suggested",
        confidence: Math.max(prev.confidence, e.confidence),
      });
  }
  return [...byKey.values()].sort((a, b) => cmp(edgeKey(a), edgeKey(b)));
}

/** First cycle found by a deterministic DFS (nodes and neighbours in ID order), as its edges; null when acyclic. */
export function findCycle(edges: readonly PrerequisiteEdge[]): PrerequisiteEdge[] | null {
  const out = new Map<string, PrerequisiteEdge[]>();
  for (const e of edges) out.set(e.prerequisiteId, [...(out.get(e.prerequisiteId) ?? []), e]);
  for (const list of out.values()) list.sort((a, b) => cmp(a.dependentId, b.dependentId));
  const nodes = [...new Set(edges.flatMap((e) => [e.prerequisiteId, e.dependentId]))].sort(cmp);
  const state = new Map<string, "active" | "done">();
  const path: PrerequisiteEdge[] = [];

  const visit = (node: string): PrerequisiteEdge[] | null => {
    state.set(node, "active");
    for (const e of out.get(node) ?? []) {
      const s = state.get(e.dependentId);
      if (s === "active") {
        const start = path.findIndex((p) => p.prerequisiteId === e.dependentId);
        return [...(start >= 0 ? path.slice(start) : []), e];
      }
      if (s === undefined) {
        path.push(e);
        const found = visit(e.dependentId);
        if (found) return found;
        path.pop();
      }
    }
    state.set(node, "done");
    return null;
  };
  for (const n of nodes) {
    if (state.has(n)) continue;
    const found = visit(n);
    if (found) return found;
  }
  return null;
}

/**
 * Cycle policy: while a cycle exists, remove its lowest-confidence SUGGESTED edge (ties by edge key).
 * A cycle with no suggested edge throws PrerequisiteCycleError.
 */
export function resolveCycles(edges: readonly PrerequisiteEdge[]): { edges: PrerequisiteEdge[]; removed: PrerequisiteEdge[] } {
  let current = normalizeEdges(edges);
  const removed: PrerequisiteEdge[] = [];
  for (let cycle = findCycle(current); cycle; cycle = findCycle(current)) {
    const suggested = cycle.filter((e) => e.origin === "suggested").sort((a, b) => a.confidence - b.confidence || cmp(edgeKey(a), edgeKey(b)));
    const drop = suggested[0];
    if (!drop) throw new PrerequisiteCycleError([...cycle.map((e) => e.prerequisiteId), cycle[0]?.prerequisiteId ?? ""]);
    removed.push(drop);
    current = current.filter((e) => edgeKey(e) !== edgeKey(drop));
  }
  return { edges: current, removed };
}

/**
 * Kahn topological order over `nodes` using only edges between them; among available nodes the smallest by `rank`
 * goes first, so ties never depend on input order. Edges must be acyclic (run resolveCycles first).
 */
export function topologicalOrder(nodes: readonly string[], edges: readonly PrerequisiteEdge[], rank: (a: string, b: string) => number): string[] {
  const set = new Set(nodes);
  const inside = edges.filter((e) => set.has(e.prerequisiteId) && set.has(e.dependentId));
  const indegree = new Map(nodes.map((n) => [n, 0]));
  for (const e of inside) indegree.set(e.dependentId, (indegree.get(e.dependentId) ?? 0) + 1);
  const available = nodes.filter((n) => indegree.get(n) === 0);
  const order: string[] = [];
  while (available.length > 0) {
    available.sort(rank);
    const next = available.shift();
    if (next === undefined) break;
    order.push(next);
    for (const e of inside) {
      if (e.prerequisiteId !== next) continue;
      const d = (indegree.get(e.dependentId) ?? 0) - 1;
      indegree.set(e.dependentId, d);
      if (d === 0) available.push(e.dependentId);
    }
  }
  if (order.length !== nodes.length) throw new RangeError("topologicalOrder requires an acyclic edge set");
  return order;
}
