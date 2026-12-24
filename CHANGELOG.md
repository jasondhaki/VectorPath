# Changelog

## 2026-12-25 — AI chat and Adzuna jobs

- The AI chat now answers general questions about jobs, skills and learning, using Google Gemini's free tier (D32). It never receives a profile, CV or score. It is for adults and is not offered in the UK, the EEA or Switzerland.
- Market and role pages show current Adzuna ads for India, the United Kingdom and the United States, with advertised pay or a labelled Adzuna Jobsworth estimate.
- Job counts and average salaries are left out, because showing them needs a commercial Adzuna licence.

## 2026-12-25 — New address

- The site is now at vectorpath-career.vercel.app. The old address, vectorpath-three.vercel.app, was removed the same day, so old links no longer open. Accounts work as before, after signing in once at the new address.

## 2026-12-24 — Free-tier features (branch `w03-free-tier-features`)

- CV files: PDF, Word and text files up to 4,000,000 bytes are read in the browser. They suggest skills and past jobs with quotes, and nothing is added until the person confirms it. The file and its text are never sent anywhere.
- Optional accounts (D28): email and password sign-in on Neon's free plan. The profile and plan progress follow the person between devices; CV quotes are left out. Accounts can be deleted from the account page. There is no password reset yet.
- Remote job ads from Jobicy on market and role pages (D29), limited to ads open to people in the chosen country. They never change a score.
- Starting courses for 39 skills, up from 7: Microsoft Learn, OpenStax and MIT OpenCourseWare. Links were checked; no subject expert reviewed them.
- Questions about each role, answered by recalculating the score with one thing changed. No language model is involved.
- Shown but not working yet (D30): AI chat, job counts and salaries, future outlook and the accuracy benchmark. Each says it is not connected and shows no made-up answer or figure. The chat page also offers the questions the score formula can answer.
- No tracker unit is completed by this work.

## 2026-12-24 — Public demo slice (branch `w02-demo-slice`)

- New UI: landing page, four fictional demo profiles, skills, opportunities, role detail, learning plan, career paths, job comparison, market, methodology and privacy pages, plus a profile the visitor creates and can export or delete.
- Matching runs in the browser on committed O*NET 31.0 and World Bank data. There is no database, account, upload or model call, and no CV text leaves the browser.
- Added `seed:reference` and `seed:macro`; wired `seed:onet` to the U06 importer.
- Next.js and eslint-config-next upgraded from 16.4.2 to 16.4.6, plus the `npm audit` fixes that need no major version change (D27).
- Not included: PDF/DOCX upload, database sessions, live job ads, reviewed courses, the benchmark, outlook and advisor. No tracker unit is completed by this slice.

## 2026-10-21 — W01 (U02, U03, U14, U18)

- QA PASS on the uncommitted integrated working tree (no commits; contract lock v1). Verified: U02 shell, tokens and states; U03 database and migrations; U14 versioned scoring domain (astra-v1 baseline, untuned); U18 redaction and evidence domain. Record: [docs/agents/qa/W01.md](docs/agents/qa/W01.md).
- QA gates, exit 0: typecheck, lint, `npm test` (unit 341/341; integration 53/53 against the local disposable test database), build, `test:e2e` (38/38 at 375, 1024 and 1440 px; third-party network blocked), `check:docs`, `agents:audit`, `db:size` (9.25 MB of 150 MB, empty schema).
- Open: BUG-W01-001 (Medium, GB/US/IN address minimization; reopened, with vp-domain; blocks U19b). BUG-W01-002 and BUG-W01-003 are closed. Browser render of the error and loading routes and screen-reader checks are BLOCKED.
- Owner decisions 2026-10-21: D25 requirement dedup keeps the highest weight and highest required level (architecture §7.1); D26 quote matching applies NFC per grapheme cluster, case-sensitive (architecture §6.2). Tracker §9 Q12, Q13 and Q14 are resolved or closed.
- Tooling: `axe-core` 4.14.0 is pinned as an exact devDependency (QA W01 §7.1 closed).
- Local Docker pgvector 0.8.1 is used for development and tests. No provider or model calls were made.

## 2026-10-20 — Owner directive: free demo mode

- Recorded owner sign-off (architecture §12, tracker D18–D24): $0 non-commercial demo, `GEMINI_TIER` unpaid/paid switch, deterministic local engine, gemini-embedding-001 768-d with manual L2 normalization, free data-source rules and attributions. Provider log statuses updated; no unit blocked.
- Installed `ai@7.0.146`, `@ai-sdk/google@4.0.101`, `dotenv@18.0.8`; `engines.node` is `>=24.0.0`; `GEMINI_TIER`/`GEMINI_API_KEY` added to the environment contract with a tested `resolveModelMode`.

## 2026-10-20 — W00

- U00: provider/logistics verification log recorded; five items blocked on the project owner (see docs/verification/providers.md).
- U01 (in review, not yet independently verified): pinned scaffold, strict TypeScript, lint boundary matrix with token check, Vitest/Playwright with network blocking, docs checker, safe environment example, nine agent role definitions, ownership map with tested hooks and diff audit, initial locked contracts (provenance, scoring, evidence).
