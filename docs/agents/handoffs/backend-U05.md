# Handoff: U05 Cache and atomic provider budgets (vp-backend)

Date: 2026-10-21. Baseline `2b1b4a6`; changes uncommitted and stacked on U04. Contract lock v1 untouched. **No migration.** The U03 schema already had ApiCache/ApiBudget/LlmCache/LlmCall plus the `(profileId,key)` unique and the general-key partial index. Schema lock: still held by backend for W02 (U04 review fixes follow).

## Acceptance (copied) and result

> Implement dated cache outcomes, atomic multi-window reservation and private model-cache helpers/metadata logging.
> Done when: concurrent tests never exceed configured effective caps, retries consume quota, stale fallback keeps its original date and personal cache keys cannot collide across profiles.

| Criterion | Implementation | Test (`tests/integration/cache-budget.test.ts` unless noted) | Result |
|---|---|---|---|
| Atomic multi-window reservation | `reserveBudget`: one interactive transaction. For each window, in a fixed order, it runs `INSERT … ON CONFLICT DO UPDATE SET used=used+1 WHERE used < limit RETURNING`, and any full window rolls back all of them. Nothing is ever released. UTC minute/day/ISO-week/month windows. | 60 concurrent calls against Adzuna caps → exactly 20, with 20 in every window. A day cap of 30 across two minutes → 20 + 10, and the denied window left **no** partial minute increment. The full 200/day holds over 12 minutes and resets at 00:00 UTC. A 0 or missing cap denies without writing. | pass |
| Effective caps (D24) | `adzunaCaps(env)` reads the env values; the existing env schema caps them at 20/200/900/2300. | unit: defaults, lowering, and 21 and 201 rejected | pass |
| Retries consume quota | `callWithBudget` reserves before **every** dispatch. Failures and 429s keep their slot, and a denied reservation stops immediately. | 3 failing attempts → 3 used; success on attempt 2 → +2; a cap reached mid-retry → `budget-exhausted` | pass |
| Dated cache outcomes | `readThrough` goes fresh cache → budgeted live → stale (≤ `staleMaxMs`) → recorded fixture (its own date) → unavailable with the real reason (`live-disabled`, `budget-exhausted` or `upstream-failed`). It always returns mode and the original `fetchedAt`. Payloads are Zod-validated, and an invalid live payload counts as a failure, never as a replacement. Keys are namespaced to the provider and a mismatched row is ignored. TTL policy: listings 24 h, market 7 d, macro 30 d. | fresh-cache date unchanged; **stale after 503 or an exhausted budget keeps T0, and the DB row is not re-dated**; cache older than the stale window is not served; fixture keeps its recording date; invalid payload is not cached; a foreign key throws | pass |
| Personal keys cannot collide across profiles | `modelCacheKey` hashes [scope incl. profileId, task, model, promptVersion, sha256(input)]. Personal get/put require an `OwnerCapability`, and reads re-check the live owner scope (`ownerWhere`). Writes share-lock the session and profile and refuse a revoked or expired owner. General rows are profile-free (partial unique index). | Identical input for profiles A and B → 2 rows, each owner gets its own payload, and an overwrite stays per owner. The general cache never returns a personal row. Raw input appears in no row. Expired entries miss, and a revoked owner can neither read nor write. | pass |
| Metadata logging, no content | `recordModelCall` uses a strict Zod object holding identifiers, status enum, latency, token counts and a code-only `fallbackReason` (`[a-z0-9-]`). Extra fields (prompt, completion, profileId, error text) are rejected. | unit: schema cases; integration: one row stored, a content-bearing call rejected | pass |

## Changed paths

- `lib/db/api-cache.ts` (new): ApiCache get/put, `reserveBudget`, `getBudgetUsed`.
- `lib/db/llm-cache.ts` (new): personal/general LlmCache and LlmCall insert.
- `lib/db/sessions.ts`: `ownerWhere` is now exported, so the personal cache reuses the same owner predicate.
- `lib/cache/budget.ts` (new): windows, `adzunaCaps`, `reserveCall`, `callWithBudget`.
- `lib/cache/api-cache.ts` (new): `TTL_MS`, `apiCacheKey`, `readThrough`.
- `lib/cache/model-cache.ts` (new): `modelCacheKey`, personal/general helpers, `modelCallSchema`, `recordModelCall`.
- `tests/unit/cache/cache.test.ts` (new, 7 tests).
- `tests/integration/cache-budget.test.ts` (new, 13 tests; under the backend grant).
- This handoff.

## Commands (2026-10-21, exit codes)

- `npx vitest run --project unit tests/unit/cache` → 1 the first time. My test caught that `apiCacheKey`'s digest omitted the provider; I fixed the code and the rerun → 0 (7/7).
- `npm run test:integration -- tests/integration/cache-budget.test.ts` → 0 (13/13)
- `npm run lint` → 1 the first time (`import type`); fixed; rerun → 0
- `npm run typecheck` → 0
- `npm test` → 0 (unit 574/574, integration 77/77)
- `npm run agents:audit` → 0
- Not run: build, dev and E2E (not assigned; this unit adds no routes or UI).

## Invariants touched

- **I09:** atomic, bounded, dated, license-aware (provider namespacing) budgets and caches.
- **I04/I11:** outcomes keep their real dates and modes; unavailable is never zero or a guess.
- **I05/I06:** personal cache entries are owner-bound and never served to another owner, a demo or the general scope.
- **I07:** personal cache rows cascade from the profile (U03 FK). Revoked owners cannot write.
- **I10:** tests make no network calls.

## Limitations and notes

1. Backoff and timeouts belong to the integration's `fetch`/`call` (U12/U11/U17). `callWithBudget` does not sleep.
2. `reserveBudget` uses `maxWait/timeout = 15 s` for the interactive transaction, because under a burst the pool queues callers. Bursts are expected only from offline seeds.
3. The minimum token-bucket rule for unpaid Gemini (10 RPM, §12.1) can use `reserveCall(db, "gemini-unpaid", { minute: 10 }, now)`. Wiring it is U08/U17.
4. `readThrough` stores only `live` rows. A recorded fixture is returned and never written into the cache, so it cannot later pose as a live fetch.
5. Retention indexes on `ApiCache.expiresAt`/`LlmCache.expiresAt` remain deferred to U27 (U03 review #10).

## REQUESTs

- **scribe, project-file-tree.md:** `lib/db/api-cache.ts`, `lib/db/llm-cache.ts`, `lib/cache/{budget,api-cache,model-cache}.ts`, `tests/unit/cache/`.

## External usage

None.
