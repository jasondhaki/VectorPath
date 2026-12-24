# Handoff — data — U06 Verified O*NET importer

Date: 2026-10-21 · Agent: vp-data · Baseline: 2b1b4a6 (working tree, uncommitted) · Contract: lock v1 (types/scoring.ts RequirementCategory unchanged; no schema change)

## Acceptance (tracker U06)

> Inspect actual files/columns/scales. Import eligible occupations, requirements, titles, tasks, related roles, zones and available supporting facts. Store manifest/checksums/actual counts. Done when: small recorded-source parser tests pass; complete permitted release import matches manifest counts; suppressed/unusable rows are accounted for; repeat run creates no duplicate records. No assumed exact occupation count.

| Criterion | Evidence |
|---|---|
| Recorded-source parser tests | tests/unit/integrations/onet/release.test.ts, 14 tests passing, over unaltered 31.0 row excerpts in data/fixtures/onet/31.0/ (PROVENANCE.json has the CC BY 4.0 attribution) |
| Full import matches manifest | Local dev DB. The script re-counts every table by `sourceVersion` and fails on any mismatch. Both runs: occupations 1016, elements 68, requirements 61880, titles 59589, tasks 18838, facts 4804 |
| Suppressed/unusable accounted | Per-file `accounts` in sources.json: rows = imported + unknownOccupation + duplicate. Flagged rows stay in the DB with `suppressed`/`notRelevant`; n/a → null, never 0 |
| Repeat run no duplicates | Second run returned identical counts, exit 0 (upsert on IDs plus createMany skipDuplicates on natural keys) |
| No hard-coded counts/zones | Version comes from Read Me.txt, scales from Scales Reference.txt and zones from Job Zone Reference.txt. 31.0 has zones 2–5, where "Job Zone 1-2" is merged into zone 2. A test checks that a zone missing from the reference stays null |

## Step 1 — U00 O*NET check (re-verified 2026-10-21, official pages)

- https://www.onetcenter.org/database.html: current release **O*NET 31.0** (Read Me: "August 2026 Release"; site updated 2026-10-06). The full-database archives are offered for download. The text archive `db_31_0_text.zip` exists (HTTP 200, 13,183,034 bytes), although the page lists only Excel/CSV/JSON/SQL/RDF.
- https://www.onetcenter.org/license_db.html: "licensed under a Creative Commons Attribution 4.0 International License". The license covers the downloadable database files only.
  - Conditions: you may "copy or adapt the information" if you credit the O*NET 31.0 Database and USDOL/ETA, link to the license and "indicate where any changes were made".
  - Trademark: the ® symbol is required, and "O*NET" is used as an adjective.
  - Developer registration is optional.
- Dictionary: https://www.onetcenter.org/dictionary/31.0/excel/ (49 files). `/dictionary/31.0/text/` returns 404, even though Read Me.txt cites it. The text headers differ from the Excel dictionary: there are no Title or Scale Name columns. The importer therefore checks the **actual text headers**.
- Structural facts found in 31.0:
  - "Skills" is split into Essential Skills (10 elements), Transferable Skills (25) and Software Skills.
  - "Alternate Titles" was renamed "Job Titles" in 30.3.
  - The Education file was added in 30.3. Sample of Reported Titles is fully contained in Job Titles.
- Proposed providers.md §3 addendum (for the scribe): "Re-verified 2026-10-21 by data/U06: 31.0 August 2026; db_31_0_text.zip sha256 6883548adf5fde64cf6f801b35d15519c9225f2732c3cab0e281c652d16b23a9 (13,183,034 bytes); the text dictionary URL /dictionary/31.0/text/ returns 404, so use the Excel/CSV dictionary pages; 31.0 Job Zones are 2–5 (1-2 merged); skills split into Essential/Transferable/Software; Alternate Titles → Job Titles (30.3)."

## Import facts

- Download URL: https://www.onetcenter.org/dl_files/database/db_31_0_text.zip, saved to the git-ignored `data/raw/onet/31.0/` (confirmed with `git check-ignore`).
- Archive sha256: `6883548adf5fde64cf6f801b35d15519c9225f2732c3cab0e281c652d16b23a9`. Per-file sha256 values for all 46 files are in `data/config/sources.json` (`onet.files`) and in the `SourceManifest` row.
- Rows written:

  | Table | Rows written |
  |---|---|
  | Occupation | 1016 (923 with a job zone; 93 null = unknown) |
  | OnetElement | 68 (knowledge 33, essential 10, transferable 25) |
  | OccupationRequirement | 61880 |
  | OccupationTitle | 59589 |
  | OccupationTask | 18838 |
  | OccupationalFact | 4804 |

- OccupationRequirement detail:
  - 5039 rows are flagged suppressed and 9597 are flagged not relevant.
  - None is missing importance or level.
  - Only 910 occupations have descriptor ratings. The rest import as occupations without requirements, which scoring treats as unscorable.
- OccupationalFact by kind: education 901, training-experience 901, work-context 911, interests 923, related-occupations 923, emerging-tasks 245.
- Row-level flags (from `accounts`):

  | File | Recommend-suppress rows | Not-relevant rows |
  |---|---|---|
  | Knowledge | 4947 | 6082 |
  | Transferable | 136 | 3217 |
  | Essential | 21 | 298 |
  | Education | 480 | — |
  | Training | 1099 | — |
  | Work context | 11491 | — |

- Rows not imported because they are duplicates or have unknown codes:
  - Job Titles: 151 duplicate rows.
  - Reported Titles: 8189/8189 rows already present in Job Titles.
  - Unknown occupation codes: 0.
- Import duration:
  - First run: 51.3 s inside the script (55.3 s wall).
  - Repeat run: 67.2 s.
  - Parse step: about 5 s.
- db:size:
  - Before: 9.25 MB. After: **64.56 MB of the 150 MB budget**.
  - Largest relations: OccupationTitle 22.48 MB (15.36 MB of it indexes, mostly the trigram GIN), OccupationRequirement 16.78 MB, OccupationalFact 10.29 MB, OccupationTask 4.80 MB.
- IDs:
  - Occupations: `onet:<SOC>` (schema comment).
  - Elements: `onet:<element id>`. This follows the locked types/scoring.ts example `onet:2.A.1.a`, **not** the schema comment `onet-element:` (see requests).
  - `sourceRecordId` = `<file>:<element id>`.
  - Scale IDs are stored raw (`IM`/`LV`); their ranges are in sources.json `onet.scales`.
- normalizedWeight and requiredLevel are computed with the domain's `normalizeOnScale` against the release's own IM (1–5) and LV (0–7) ranges. The ≥0.50 inclusion rule is left to scoring.
- Not imported, with reasons recorded in sources.json `notImported`:
  - Abilities, Work Activities and Work Styles: not in the locked RequirementCategory.
  - Software Skills: U09.
  - Task Ratings, DWAs, Specific Interest Areas and metadata files: not required by U06.
- Task Type (Core/Supplemental) has no column, so it is not stored.
- Typical education: `OccupationalFact` kind `education` holds the RL/RQ category percentages with their labels, plus the certification IM. U23 derives what to display.

## Changed paths (all data-owned)

- lib/integrations/onet/release.ts — pure mapper. It checks exact headers, reads scales and zones from the release, pairs requirements, builds titles, tasks and facts, and keeps the row accounting.
- lib/integrations/onet/files.ts — reads the release directory (strict UTF-8) and computes sha256 values.
- scripts/seed-onet.ts — the import:
  - guards against any non-local `DATABASE_URL`;
  - writes the SourceManifest and IngestionRun (checkpoint stages);
  - upserts and inserts with skipDuplicates;
  - verifies counts;
  - writes sources.json.
  - It refuses to re-import the same version from a different archive.
  - `--dry-run` writes nothing.
- data/config/sources.json — the generated manifest: version, URLs, license, attribution, checksums, scales, zones, accounts, counts and notImported.
- data/fixtures/onet/31.0/*.txt (20 files) + PROVENANCE.json — unaltered row excerpts (11-1011.00, 47-2111.00).
- tests/unit/integrations/onet/release.test.ts
- docs/agents/handoffs/data-U06.md
- Local only, not in the repository: data/raw/onet/31.0/ (zip + extracted).

## Commands (2026-10-21, working tree)

| Command | Exit | Result |
|---|---|---|
| `npx tsx --conditions=react-server scripts/seed-onet.ts --dry-run` | 0 | parsed, no writes |
| `npm run db:size` (before) | 0 | 9.25 MB |
| `npx tsx --conditions=react-server scripts/seed-onet.ts` | 0 | imported + verified, 51.3 s |
| same, repeat | 0 | identical counts, 67.2 s |
| `npm run db:size` (after) | 0 | 64.56 MB / 150 MB |
| `npm run typecheck` | 0 | |
| `npm run lint` | 0 | |
| `npm run test:unit` | 0 | 20 files, 593 tests (14 new) |
| `npm run check:docs` | 0 | |
| `npm run agents:audit` | 0 | |

- No integration tests were added: `tests/integration/` is not data-owned, so `npm test` was not run for this unit.
- QA-reported TS2345 at files.ts:28: fixed (`new Set<string>`); typecheck now passes.

## Requests

1. **Lead (package.json):** replace the stub with `"seed:onet": "tsx --conditions=react-server scripts/seed-onet.ts"`.
2. **Backend / lead (ID convention):** the schema comment for OnetElement.id says `onet-element:2.A.1.a` and Skill.id mentions `onet-element:`, while the locked contract types/scoring.ts says `onet:2.A.1.a`. I followed the contract. Please align the schema comment, or say which convention should win before U08/U09 build on it.
3. **Scribe:** add the providers.md §3 addendum above, and in architecture §12, which describes the dictionary URL, note that the 31.0 text dictionary URL returns 404.
4. **QA (optional):** an integration test that runs the mapper fixture through `seed-onet`'s write path on the test DB, to cover idempotency in CI. A test-DB target option for the script would also be needed: today it only uses `.env.local` `DATABASE_URL` and refuses any non-local host.

## Limitations / risks

- **Size budget:** O*NET rows take 55 MB before any vectors. 768-d vectors on all 59,589 titles would be about 180 MB and exceed the 150 MB budget, so U08 must embed a curated subset (occupations/elements, or primary titles only). Not decided here: **DECISION NEEDED in U08**.
- OccupationTitle is unique on (occupationCode, normalized) without a version. A future release's titles that already exist would be skipped, so the per-version count check would fail. It would fail clearly, not silently, and needs a version-aware rule when 31.x lands.
- The text dictionary page is a 404. Header checks rely on the actual 31.0 files, re-verified against the Excel dictionary's semantics.
- The mapper's title normalization (`onet-title-v1`: NFKC, lowercase, collapsed whitespace) must also be used by later alias lookups.

## Invariants

- I-data provenance (§3): every row carries `sourceVersion`; the manifest holds the license, attribution and checksums. Covered by tests and by the count verification.
- Null ≠ 0: covered by the "n/a → null" test.
- No invented taxonomy, counts or zones: covered by the zone test and the header-check test.
- No deletion of unrelated or versioned records: the import only inserts or upserts; there are no deletes.

## External usage

- onetcenter.org: 6 page fetches plus 3 HEAD requests and 1 archive download (13.2 MB).
- No model or provider API calls.
