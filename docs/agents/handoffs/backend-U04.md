# Handoff: U04 Guest sessions and access (vp-backend)

Date: 2026-10-21. Baseline `2b1b4a6`; changes uncommitted. Contract lock v1 untouched (no `types/` change). Schema lock: held by backend for W02; **no migration was needed for U04** (schema from U03 already had GuestSession/Profile/RateLimit).

## Acceptance (copied) and result

> Implement hashed guest tokens, session expiry/revocation, scoped capabilities, origin/CSRF checks, private cache policy and rate-limit primitives.
> Done when: owner read/write succeeds; other guest, wrong child ID and expired session fail; demo read succeeds but all demo writes fail; cross-origin mutation test fails safely.

| Criterion | Implementation | Test | Result |
|---|---|---|---|
| Hashed guest tokens | 32 random bytes, base64url, in an httpOnly cookie; the DB stores SHA-256 hex only. Malformed tokens are never hashed or queried. | unit `guest token`; integration `stores only the token hash` (raw token absent from the table) | pass |
| Expiry / revocation | 30-day session TTL; profile expires after 30 days of inactivity. Both are enforced **in the query predicate** on every owner read/write, not by a cleanup job. Revocation is idempotent. Profile creation share-locks the session row and refuses a revoked/expired session. | integration `expired session, inactive profile and revoked session all fail` | pass |
| Scoped capabilities | `OwnerCapability`/`SessionCapability` are nominal classes (ES-private field) that only `lib/session/access.ts` can construct. Every owner query binds `id + sessionId + live session + active profile`. | integration `capabilities cannot be minted…`; forged-scope cases | pass |
| Owner read/write | `authorizeRead`/`authorizeOwner` → `updateOwnedProfile` (optimistic revision, bumps revision + lastActiveAt) | `owner reads and writes; … stale write` | pass |
| Other guest / wrong child ID | Unknown, foreign, malformed and expired ids all return `null` (= 404). `findOwnedJobTargetFor` binds the child to the owner's profile. | `another guest's token…`, `a child id belonging to another profile…` | pass |
| Demo read OK, all demo writes fail (U03 review #8) | Demo profiles have `sessionId NULL`, so no owner predicate can match them; `authorizeOwner` never issues a capability for a demo profile; reads go through `findDemoProfile`. | `demo immutability` (3 tests) — includes forged scopes and a demo child row | pass |
| Cross-origin mutation fails safely | `isAllowedMutation` accepts only the configured `NEXT_PUBLIC_APP_URL` origin; Host is never trusted; no Origin → only `Sec-Fetch-Site: same-origin`; malformed config fails closed. `proxy.ts` returns a private 403 JSON before any handler. | unit `same-origin mutation check`, `proxy` (incl. multipart and DELETE) | pass |
| Private cache policy | `PRIVATE_NO_STORE` = `Cache-Control: private, no-store, max-age=0` + `Vary: Cookie`; proxy sets it on every `/api/*` response and on its 403. | unit `proxy` | pass |
| Rate-limit primitives | HMAC-SHA256(`SESSION_SECRET`, action‖subject) keys; one-statement `INSERT … ON CONFLICT … RETURNING` counter; UTC fixed windows with bounded `expiresAt`; denied hits still count. Defaults: 5 analyses/hour/session, 40/day/IP. | integration: 20 concurrent hits → exactly 5 allowed, only 64-hex keys stored; window rollover | pass |

## Changed paths

- `lib/db/sessions.ts` (new): session and owner-scoped profile/child queries.
- `lib/db/rate-limits.ts` (new): atomic counter.
- `lib/session/token.ts` (new): token, hash, TTLs, cookie spec.
- `lib/session/access.ts` (new): capabilities, session start/resolve/revoke, owner/demo read authorization.
- `lib/session/http.ts` (new): same-origin check and `PRIVATE_NO_STORE`. It has no framework or env imports, so `proxy.ts` can use it.
- `lib/session/rate-limit.ts` (new): secret resolution, HMAC keys, `checkRateLimit`.
- `proxy.ts` (new).
- `tests/unit/session/session.test.ts` (new, 10 tests).
- `tests/integration/session-access.test.ts` (new, 11 tests; under the backend grant).
- This handoff.

## Commands (2026-10-21, exit codes)

- `npx vitest run --project unit tests/unit/session` → 0 (10/10)
- `npm run test:integration -- tests/integration/session-access.test.ts` → 0 (11/11)
- `npm run typecheck` → 2 the first time (`exactOptionalPropertyTypes` on `consentVersion`); fixed; rerun → 0
- `npm run lint` → 0
- `npm test` → 0 (unit 534/534, integration 64/64; local Docker test DB via `.env.local`)
- `npm run agents:audit` → 0
- Not run, because they were not assigned: build, dev and E2E. **The lead/QA must run build and E2E**: `proxy.ts` is new and has only been exercised in unit tests.

## Invariants touched

- **I06:** owner scope, demo immutability, CSRF and expiry; covered by the tests above.
- **I07:** revoke-before-delete primitive (`revokeGuestSession`). Full transactional deletion belongs to U19b/U26.
- **I10:** no external calls. Tests use only loopback.

## Limitations and notes

1. **Demo immutability is enforced structurally at the query/capability layer, not by a DB trigger.** Raw Prisma writes from inside `lib/db` could still touch a demo row. All owner-write helpers in `lib/db/sessions.ts` bind `sessionId`. Future write helpers must take an `OwnerScope`. If wanted, a trigger with a seed bypass could come with U25.
2. `proxy.ts` reads `process.env.NEXT_PUBLIC_APP_URL`, which Next inlines at build time. **E2E/dev on a non-3000 port** must set `NEXT_PUBLIC_APP_URL` to that origin, or same-origin POSTs will get 403. There are no POST routes yet, so the current E2E is unaffected.
3. Without an Origin header, a mutation is rejected unless the request carries `Sec-Fetch-Site: same-origin`. Non-browser clients therefore need to send Origin.
4. With no `SESSION_SECRET` in local fixture/mock development, a random per-process HMAC key is used and counters reset on restart. In production or any live mode, a missing or short secret (<32 characters) throws (fail closed).
5. The global quota-derived analysis cap (`CV_ANALYZE_DAILY_CAP`) is applied by U19b using `checkRateLimit` with a constant subject. `lastActiveAt` is bumped on owner writes only.
6. Cookie setting and reading in route handlers and actions (`cookies()`) will be wired by the first route that needs a session (U19b/U20). `sessionCookie()` provides the name and options.

## REQUESTs

- **lead, `.env.example`:** add a comment above `SESSION_SECRET=`:
  `# ≥32 random characters (e.g. openssl rand -hex 32). Required when NODE_ENV=production or DATA_MODE/LLM_MODE=live; HMAC key for rate-limit subjects.`
  Also add a comment above `NEXT_PUBLIC_APP_URL`: `# Must equal the browser origin exactly; state-changing requests from any other origin get 403.`
- **lead/QA:** run `npm run build` and E2E with the new `proxy.ts`.
- **scribe, project-file-tree.md:** `proxy.ts` now exists (U04). Add `lib/db/sessions.ts`, `lib/db/rate-limits.ts`, `lib/session/{token,access,http,rate-limit}.ts` and `tests/unit/session/`.

## External usage

None.
