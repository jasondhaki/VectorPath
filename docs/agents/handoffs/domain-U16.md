# Handoff — U16 Complete gap/workload/plan domain (vp-domain)

Date: 2026-10-21. Wave W02. Baseline `2b1b4a6`; the changes here are uncommitted on top of it.

## Summary

This unit is the single canonical workload estimator (architecture §7.3, D05) plus the §8.1 plan mechanics, as pure functions under `lib/domain/plan/`. It produces the locked `WorkloadBreakdown` v1 unchanged, and Reach (U14) consumes it as is. All values are full precision; the only rounding is the ceiling in the completion-date rule.

- **`prerequisites.ts`**
  - Edge normalization: duplicates merged, manual wins, confidence validated.
  - Deterministic cycle detection.
  - Cycle policy: remove the lowest-confidence suggested edge in a cycle (ties by edge key). A cycle of only manual edges throws `PrerequisiteCycleError` (catalog error, repair required).
  - Kahn topological order with an injected tie rank.
- **`workload.ts`, `computeWorkload`**
  - Weekly hours: 1–40, default 8.
  - Endpoint validation: an unknown endpoint on a manual edge throws; on a suggested edge the edge is dropped and reported.
  - Closure: all role gaps (c < 0.90) plus unmet transitive prerequisites. A met prerequisite stops the walk. Items are deduplicated by canonical ID with the highest required level.
  - Residual = clamp01(1 − c), using the same effective coverage as Fit. A prerequisite with no coverage evidence has residual 1.
  - Resource choice: the lowest-hours resource eligible at the required level (ties by ID).
  - Unique-resource hours = resource hours × the **maximum** residual among the items it serves.
  - Uncovered hours = default hours (software 20 / knowledge 30 / essential 15 / transferable 15) × residual.
  - H = resource hours + uncovered hours; W = H / weekly hours.
  - Priority = w × (1 − c). Prerequisites inherit the highest dependent priority.
  - Topological order ties: priority, then category preference (Foundations, Knowledge, Tools), then ID. Category preference is only a tie-break and never overrides dependencies.
- **`phases.ts`**
  - `packPhases`: shared resources form one work unit. Units are ordered prerequisite-first; an unavoidable conflict from a shared resource is reported in `orderConflicts`, not hidden. Phases hold at most 3 weeks × weekly hours and at most 4 active units. Oversized units are split into stable segments (`resource:<id>#n`). Scheduled hours = H.
  - `displayItems`: the first 12 by priority, with a hidden count. The total stays complete.
  - `estimatedLearningCompletion(start, H, weekly)`: start + ceil(H / weekly) × 7 days in UTC date-only arithmetic. The start date is injected. It is called *learning* completion, not job readiness.
- **`scoring/weights.ts`:** the §7.3/§8.1 baseline constants are added there (`workload`, `plan`), because §7 puts every tunable constant in that file. These are the architecture's literal values, not tuning, and the scoring version is unchanged. Lead/reviewer: please confirm this placement for a protected file.

## Acceptance (copied)

> All-gap/prerequisite closure, unique-resource workload, uncovered estimates (software 20, knowledge 30, essential 15, transferable 15), topological ordering, cycle policy, phase segmentation and date arithmetic (inject the clock/start date). Done when: one resource serving several gaps is counted once (max residual); all gaps remain in total hours despite first-twelve display; manual cycle errors, empty catalog, oversized resource and weekly-hours (1–40, default 8) tests pass; your output reproduces tests/fixtures/contracts/scoring.example.json's workload (H 96, W 12). Pure domain, no I/O, no rounding before display.

| Criterion | Test (tests/unit/domain/plan/) |
|---|---|
| Reproduces the fixture workload (H 96, W 12), going from Fit coverage to the workload and on to Reach 0.5 | workload.test.ts "reproduces scoring.example.json's workload" — `toEqual` on the whole breakdown |
| Shared resource counted once at max residual | workload.test.ts "counts a resource serving several gaps once" |
| All gaps in the total despite first-twelve display | phases.test.ts "shows the first twelve … total hours include all" (15 items: 12 shown, total 450, scheduled 450) |
| Manual cycle errors, including a self-loop; the suggested-edge removal rule | workload.test.ts "§8.1 prerequisite DAG validation and cycle policy" |
| Empty catalog | workload.test.ts "default hours × residual … (empty catalog)"; zero-gap case |
| Oversized resource | phases.test.ts "splits an oversized resource" (100 h at 8/wk → 24, 24, 24, 24, 4) |
| Weekly hours 1–40, default 8 | workload.test.ts "weekly hours" |
| Transitive prerequisite closure, met prerequisites stop the walk, highest required level | workload.test.ts closure tests |
| Topological order and tie rules | workload.test.ts priority-order test; `topologicalOrder` input-order independence |
| Dates in UTC | phases.test.ts: month, year and leap-day boundaries, floating-point noise, invalid dates |

## Changed paths

- New: `lib/domain/plan/prerequisites.ts`, `lib/domain/plan/workload.ts`, `lib/domain/plan/phases.ts`, `tests/unit/domain/plan/workload.test.ts`, `tests/unit/domain/plan/phases.test.ts`, this record.
- Modified: `lib/domain/scoring/weights.ts` (workload/plan baseline constants appended).
- BUG-W01-004 (same session, recorded in domain-U18.md): `lib/domain/redaction/redact.ts`, `lib/domain/redaction/gazetteer.ts`, `tests/unit/domain/redaction/redact.test.ts`, `docs/agents/handoffs/domain-U18.md`.

## Contract

- `types/scoring.ts` `cf091811…` `WorkloadBreakdown` v1 is produced unchanged. It was sufficient, so there is no REQUEST.
- All other input/output types are domain-local and **PROVISIONAL** until the U24 plan DTO / U15 service DTO lock (marked in code): `PrerequisiteEdge`, `KnownItem`, `CatalogResource`, `WorkloadInput`, `PlanItem`, `WorkloadResult`, `PhaseSegment`, `Phase` and `PhasePlan`.

## Decisions and assumptions (reviewer please check)

1. A met prerequisite (c ≥ 0.90) is not added, and its own prerequisites are not walked.
2. The caller supplies only vetted, eligible resources (free-access and link-status filtering happens upstream). Eligibility means the resource covers the item at a level ≥ the required level.
3. A prerequisite-only item gets priority 0 of its own and inherits the maximum priority of its dependents.
4. Phase packing is sequential. A shared resource that cannot satisfy prerequisite order is still scheduled once and reported in `orderConflicts`.
5. The completion date ignores floating-point noise below 1e-9 weeks.

## Not in scope here

- Search-URL fallback for gaps with no resource (U24 rendering).
- Progress-key regeneration diffs (U24).
- JD targets (U33).
- Path edge workloads (U09/U28). These consume `computeWorkload` with a reference profile.

## Commands (2026-10-21)

| Command | Exit | Result |
|---|---|---|
| `npx vitest run --project unit tests/unit/domain/plan` | 0 | 33 passed |
| `npm run typecheck` | 0 | clean |
| `npx eslint --max-warnings 0 lib/domain tests/unit/domain` | 0 | clean |
| `npm run lint` | 1 | **Not domain:** one error in `lib/db/api-cache.ts:3` (consistent-type-imports), which is backend U05 work in progress |
| `npm run test:unit` | 0 | **574 passed** (19 files) |
| `npm run agents:audit` | 0 | passed |
| `npm test`, build, E2E | not run | not assigned; aggregate run belongs to the lead's integration |

## Invariants

- I03: pure and deterministic. Ordering never depends on input order (tested).
- I11: no fabricated resources. Uncovered items are labelled with estimated default hours.
- I14: one canonical workload model, consumed by Reach; the result is learning completion, not hiring readiness.

## Doc/tree updates requested (scribe)

- project-file-tree.md: name `lib/domain/plan/{prerequisites,workload,phases}.ts` and `lib/domain/redaction/gazetteer.ts`.
- Architecture §7.3/§8.1: record decisions 1, 3 and 4 above as clarifications, if accepted.

## External usage

None.

## Review fixes (review docs/agents/reviews/U16.md, APPROVED WITH NONBLOCKING NOTES) — 2026-10-21

| # | Fix | Regression test |
|---|---|---|
| F1 | `computeWorkload` throws RangeError when one ID appears twice anywhere across `coverages` and `extraCoverage`, including an `extraCoverage` entry for a role requirement. There is no order-dependent winner. | workload.test.ts "F1: duplicate coverage IDs throw…" (3 cases) |
| F2 | Permutation tests. Reversed and rotated requirements, coverages, known items, edges (including a resolved suggested cycle and two dropped invalid suggested edges) and resources give a deep-equal `WorkloadResult` and `PhasePlan`. `droppedInvalidSuggestedEdges` is now sorted by edge key, the one output that still followed input order. | phases.test.ts "F2: … identical across shuffled inputs" |
| F4 | Lead decision recorded: a shared resource is scheduled once, a prerequisite-order collision is reported in `orderConflicts`, and H is unchanged. The doc comment now says single unit keys, matching the code. U24 must surface `orderConflicts`. | existing "reports (does not hide) an order conflict" |
| F14 | (a) An oversized unit starting in a partly filled phase, then (b) the 4-unit cap reached with that unit's continuation segment. Literal result at 8 h/week: phases [24, 19, 3]; segments `rA#0:10, rB#0:14` / `rB#1:16, rC#0:1, rD#0:1, rE#0:1` / `rF#0:3`. (c) A suggested cycle is resolved inside `computeWorkload`. | phases.test.ts "F14: …"; workload.test.ts "F14: resolves a suggested cycle inside computeWorkload" |

F3/F5/F9/F10 go to scribe as §8.1 clarifications; F7/F8/F11 are U15/U24 contract notes. No domain change for either.

Changed: `lib/domain/plan/workload.ts`, `lib/domain/plan/phases.ts` (comment only), `tests/unit/domain/plan/{workload,phases}.test.ts`, this record.

| Command | Exit | Result |
|---|---|---|
| `npm run typecheck` | 0 | clean |
| `npm run lint` | 0 | clean (the backend error from the first handoff is fixed) |
| `npm run test:unit` | 0 | **579 passed** (19 files) |
