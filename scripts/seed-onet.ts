// npm run seed:onet — import a verified O*NET text release into the LOCAL database (U06, architecture §4.1).
// Run with the react-server condition so lib/db's server-only guard resolves outside Next.js.
//
// Download (developer machine; data/raw/ is git-ignored, the raw release is never committed):
//   curl -fL -o data/raw/onet/31.0/db_31_0_text.zip https://www.onetcenter.org/dl_files/database/db_31_0_text.zip
//   unzip data/raw/onet/31.0/db_31_0_text.zip -d data/raw/onet/31.0/extracted
// Options: --dir <extracted release dir> --archive <zip> --dry-run (parse and account only; no database writes).
//
// Idempotent and resumable: occupations/elements upsert on their IDs; everything else inserts on natural keys with
// skipDuplicates, so a repeat or interrupted run never duplicates rows and never deletes unrelated/versioned records.
import { statSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { config } from "dotenv";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { getEnv } from "@/lib/config/env";
import { fileSha256, loadReleaseDir } from "@/lib/integrations/onet/files";
import { ONET_LICENSE_ID, ONET_SOURCE, buildRelease, type OnetRelease } from "@/lib/integrations/onet/release";

config({ path: ".env.local", quiet: true });

const SOURCES_JSON = "data/config/sources.json";
const CHUNK = 2000;
const VERIFIED = ["occupations", "elements", "requirements", "titles", "tasks", "facts"] as const;
const ArchiveChecksum = z.object({ archive: z.object({ sha256: z.string() }) });
const LICENSE_URL = "https://www.onetcenter.org/license_db.html";
const LICENSE_CHECKED = "2026-10-21";
/** Verbatim modified-data attribution (architecture §12 source table, from license_db.html). */
const ATTRIBUTION = (v: string) =>
  `This page includes information derived and modified from the O*NET ${v} Database by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the CC BY 4.0 license. O*NET® is a trademark of USDOL/ETA. USDOL/ETA has not approved, endorsed, or tested these modifications.`;

const { values: args } = parseArgs({
  options: {
    dir: { type: "string", default: "data/raw/onet/31.0/extracted/db_31_0_text" },
    archive: { type: "string", default: "data/raw/onet/31.0/db_31_0_text.zip" },
    "dry-run": { type: "boolean", default: false },
  },
});

function expectedCounts(r: OnetRelease) {
  return {
    occupations: r.occupations.length,
    occupationsWithZone: r.occupations.filter((o) => o.zone !== null).length,
    elements: r.elements.length,
    requirements: r.requirements.length,
    requirementsSuppressed: r.requirements.filter((q) => q.suppressed).length,
    requirementsNotRelevant: r.requirements.filter((q) => q.notRelevant).length,
    requirementsMissingImportanceOrLevel: r.requirements.filter((q) => q.rawImportance === null || q.rawLevel === null).length,
    titles: r.titles.length,
    tasks: r.tasks.length,
    facts: r.facts.length,
    factsByKind: Object.fromEntries([...new Set(r.facts.map((f) => f.kind))].sort().map((k) => [k, r.facts.filter((f) => f.kind === k).length])),
  };
}

function assertLocal(url: string) {
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
    throw new Error(`seed:onet writes only to a local development database (DATABASE_URL host is not local). Remote seeding needs an approved U27 runbook.`);
  }
}

async function main() {
  const started = Date.now();
  if (!existsSync(args.archive)) throw new Error(`Release archive not found at ${args.archive}; see the download steps in scripts/seed-onet.ts.`);
  const archive = { file: args.archive.split(/[\\/]/).pop() ?? args.archive, bytes: statSync(args.archive).size, sha256: fileSha256(args.archive) };
  const fetchedAt = statSync(args.archive).mtime;
  const { files, inventory } = loadReleaseDir(args.dir);
  const release = buildRelease(files);
  const { version } = release;
  const counts = expectedCounts(release);
  const checksums = { archive, files: Object.fromEntries(Object.entries(inventory).map(([n, f]) => [n, f.sha256])) };
  console.log(`O*NET ${version} (${release.releaseLabel}) parsed in ${Date.now() - started} ms:`, counts);

  const manifest = {
    source: ONET_SOURCE,
    version,
    release: release.releaseLabel,
    downloadUrl: `https://www.onetcenter.org/dl_files/database/${archive.file}`,
    dictionaryUrl: `https://www.onetcenter.org/dictionary/${version}/text/`,
    licenseId: ONET_LICENSE_ID,
    licenseUrl: LICENSE_URL,
    licenseCheckedAt: LICENSE_CHECKED,
    attribution: ATTRIBUTION(version),
    useDecision: "verified CC BY 4.0 (license_db.html, checked 2026-10-21): copy/adapt with credit, license link and modification notice; full bulk download offered by the publisher",
    fetchedAt: fetchedAt.toISOString(),
    archive,
    scales: release.scales,
    jobZones: release.jobZones,
    files: inventory,
    accounts: release.accounts,
    counts,
    notImported: {
      "Abilities.txt, Work Activities.txt, Work Styles.txt": "not a locked RequirementCategory (types/scoring.ts); add with a contract change",
      "Software Skills.txt": "software mapping is U09 (seed:map-software)",
      "Specific Interest Areas.txt, Task Ratings.txt, Tasks to DWAs.txt, GWA/IWA/DWA files, crosswalk and metadata files": "not required by U06 acceptance",
    },
  };

  if (args["dry-run"]) {
    console.log("Dry run: no database writes, sources.json unchanged.");
    return;
  }

  const url = getEnv().DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env.local.");
  assertLocal(url);
  const db = getDb();
  try {
    const existing = await db.sourceManifest.findUnique({ where: { source_version: { source: ONET_SOURCE, version } } });
    const priorArchive = ArchiveChecksum.safeParse(existing?.checksums).data?.archive.sha256;
    if (existing && priorArchive !== archive.sha256) {
      throw new Error(`O*NET ${version} was already imported from a different archive (sha256 ${String(priorArchive)}); refusing to mix release bytes.`);
    }
    const sm = await db.sourceManifest.upsert({
      where: { source_version: { source: ONET_SOURCE, version } },
      create: { source: ONET_SOURCE, version, licenseId: ONET_LICENSE_ID, useDecision: manifest.useDecision, checksums, counts, fetchedAt },
      update: {},
    });
    const run = await db.ingestionRun.create({ data: { manifestId: sm.id, command: "seed:onet", status: "running", checkpoint: { stage: "occupations" } } });
    const stage = (name: string) => db.ingestionRun.update({ where: { id: run.id }, data: { checkpoint: { stage: name } } });

    try {
      // O*NET-owned fields only; sector/green/embedding belong to later seeds and are never overwritten here.
      for (let i = 0; i < release.occupations.length; i += 200) {
        await db.$transaction(release.occupations.slice(i, i + 200).map((o) => {
          const data = { title: o.title, description: o.description, majorGroup: o.majorGroup, minorGroup: o.minorGroup, zone: o.zone, zoneScale: o.zoneScale, sourceVersion: version };
          return db.occupation.upsert({ where: { code: o.code }, create: { code: o.code, ...data }, update: data });
        }));
      }
      await stage("elements");
      await db.$transaction(release.elements.map((e) => {
        const data = { kind: e.kind, name: e.name, description: e.description, sourceVersion: version };
        return db.onetElement.upsert({ where: { id: e.id }, create: { id: e.id, ...data }, update: data });
      }));
      const insert = async <T>(name: string, rows: T[], write: (chunk: T[]) => Promise<unknown>) => {
        await stage(name);
        for (let i = 0; i < rows.length; i += CHUNK) await write(rows.slice(i, i + CHUNK));
      };
      await insert("requirements", release.requirements, (chunk) =>
        db.occupationRequirement.createMany({ data: chunk.map((q) => ({ ...q, kind: "descriptor", sourceVersion: version })), skipDuplicates: true }));
      await insert("titles", release.titles, (chunk) =>
        db.occupationTitle.createMany({ data: chunk.map((t) => ({ ...t, sourceVersion: version })), skipDuplicates: true }));
      await insert("tasks", release.tasks, (chunk) =>
        db.occupationTask.createMany({ data: chunk.map((t) => ({ ...t, sourceVersion: version })), skipDuplicates: true }));
      await insert("facts", release.facts, (chunk) =>
        db.occupationalFact.createMany({ data: chunk.map((f) => ({ ...f, sourceVersion: version })), skipDuplicates: true }));

      // Verify the database now holds exactly the manifest counts for this version.
      await stage("verify");
      const v = { sourceVersion: version };
      const actual = {
        occupations: await db.occupation.count({ where: v }),
        elements: await db.onetElement.count({ where: v }),
        requirements: await db.occupationRequirement.count({ where: v }),
        titles: await db.occupationTitle.count({ where: v }),
        tasks: await db.occupationTask.count({ where: v }),
        facts: await db.occupationalFact.count({ where: v }),
      };
      const mismatches = VERIFIED.filter((k) => actual[k] !== counts[k]).map((k) => `${k} ${actual[k]} ≠ ${counts[k]}`);
      if (mismatches.length > 0) throw new Error(`Database counts differ from the manifest: ${mismatches.join("; ")}`);

      await db.sourceManifest.update({ where: { id: sm.id }, data: { counts, checksums } });
      const processed = Object.values(actual).reduce((a, n) => a + n, 0);
      await db.ingestionRun.update({ where: { id: run.id }, data: { status: "completed", processed, finishedAt: new Date(), checkpoint: { stage: "done" } } });
      const all = existsSync(SOURCES_JSON) ? z.record(z.string(), z.unknown()).parse(JSON.parse(readFileSync(SOURCES_JSON, "utf8"))) : {};
      writeFileSync(SOURCES_JSON, `${JSON.stringify({ ...all, onet: manifest }, null, 2)}\n`);
      console.log(`Imported and verified in ${((Date.now() - started) / 1000).toFixed(1)} s:`, actual);
    } catch (error) {
      await db.ingestionRun.update({ where: { id: run.id }, data: { status: "failed", errors: 1, finishedAt: new Date() } });
      throw error;
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
