import { z } from "zod";
import { normalizeOnScale } from "@/lib/domain/scoring/requirements";

// O*NET database release mapper (U06, architecture §4.1 "O*NET import rule"). Pure: takes the text (tab-delimited)
// release files as strings and returns validated records plus an accounting of every row. Headers are checked
// exactly against the 31.0 text dictionary; an unexpected column or a missing file fails clearly. No counts, zone
// values or scale ranges are hard-coded: they come from the release itself (Scales Reference, Job Zone Reference).

export const ONET_SOURCE = "onet";
export const ONET_LICENSE_ID = "CC-BY-4.0";

/** Exact headers of the files this importer reads (text format, verified against the 31.0 download 2026-10-21). */
export const ONET_FILES = {
  readMe: { name: "Read Me.txt", header: null },
  occupations: { name: "Occupation Data.txt", header: ["O*NET-SOC Code", "Title", "Description"] },
  contentModel: { name: "Content Model Reference.txt", header: ["Element ID", "Element Name", "Description"] },
  scales: { name: "Scales Reference.txt", header: ["Scale ID", "Scale Name", "Minimum", "Maximum"] },
  jobZoneReference: { name: "Job Zone Reference.txt", header: ["Job Zone", "Name", "Experience", "Education", "Job Training", "Examples", "SVP Range"] },
  jobZones: { name: "Job Zones.txt", header: ["O*NET-SOC Code", "Job Zone", "Date", "Domain Source"] },
  knowledge: { name: "Knowledge.txt", header: ratingHeader() },
  essential: { name: "Essential Skills.txt", header: ratingHeader() },
  transferable: { name: "Transferable Skills.txt", header: ratingHeader() },
  jobTitles: { name: "Job Titles.txt", header: ["O*NET-SOC Code", "Job Title", "Short Title", "Source(s)"] },
  reportedTitles: { name: "Sample of Reported Titles.txt", header: ["O*NET-SOC Code", "Reported Job Title", "Shown in My Next Move"] },
  tasks: { name: "Task Statements.txt", header: ["O*NET-SOC Code", "Task ID", "Task", "Task Type", "Incumbents Responding", "Date", "Domain Source"] },
  emergingTasks: { name: "Emerging Tasks.txt", header: ["O*NET-SOC Code", "Task", "Category", "Original Task ID", "Original Task", "Date", "Domain Source"] },
  related: { name: "Related Occupations.txt", header: ["O*NET-SOC Code", "Related O*NET-SOC Code", "Relatedness Tier", "Index"] },
  education: { name: "Education.txt", header: categoryHeader(false) },
  educationCategories: { name: "Education Categories.txt", header: ["Element ID", "Element Name", "Scale ID", "Category", "Category Description"] },
  training: { name: "Training and Experience.txt", header: categoryHeader(false) },
  trainingCategories: { name: "Training and Experience Categories.txt", header: ["Element ID", "Element Name", "Scale ID", "Category", "Category Description"] },
  interests: { name: "Career Interest Types.txt", header: ["O*NET-SOC Code", "Element ID", "Element Name", "Scale ID", "Data Value", "Date", "Domain Source"] },
  workContext: { name: "Work Context.txt", header: categoryHeader(true) },
} as const;

function ratingHeader(): string[] {
  return ["O*NET-SOC Code", "Element ID", "Element Name", "Scale ID", "Data Value", "N", "Standard Error", "Lower CI Bound", "Upper CI Bound", "Recommend Suppress", "Not Relevant", "Date", "Domain Source"];
}
function categoryHeader(notRelevant: boolean): string[] {
  return ["O*NET-SOC Code", "Element ID", "Element Name", "Scale ID", "Category", "Data Value", "N", "Standard Error", "Lower CI Bound", "Upper CI Bound", "Recommend Suppress", ...(notRelevant ? ["Not Relevant"] : []), "Date", "Domain Source"];
}

export type OnetFileKey = keyof typeof ONET_FILES;
/** Returns the text of one release file; throws when it is absent. */
export type OnetFiles = (key: OnetFileKey) => string;

/** Descriptor files imported as requirements, mapped to the locked RequirementCategory values (types/scoring.ts). */
export const REQUIREMENT_FILES = ["essential", "transferable", "knowledge"] as const;

const SOC = /^\d{2}-\d{4}\.\d{2}$/;
const ELEMENT = /^\d+(\.[A-Za-z0-9]+)+$/;

export class OnetFormatError extends Error {}

/** Splits a tab-delimited file into records keyed by header, after checking the header exactly. Handles CRLF/BOM. */
export function parseTsv(text: string, file: string, header: readonly string[]): Record<string, string>[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const actual = (lines[0] ?? "").split("\t");
  if (actual.length !== header.length || actual.some((h, i) => h !== header[i])) {
    throw new OnetFormatError(`${file}: unexpected columns [${actual.join(" | ")}]; expected [${header.join(" | ")}]`);
  }
  return lines.slice(1).map((line, i) => {
    const cells = line.split("\t");
    if (cells.length !== header.length) throw new OnetFormatError(`${file}: line ${i + 2} has ${cells.length} cells, expected ${header.length}`);
    return Object.fromEntries(header.map((h, j) => [h, cells[j] ?? ""]));
  });
}

/** "n/a" and empty cells are missing values (null), never zero. */
function num(cell: string | undefined, where: string): number | null {
  if (cell === undefined || cell === "" || cell === "n/a") return null;
  const v = Number(cell);
  if (!Number.isFinite(v)) throw new OnetFormatError(`${where}: non-numeric value "${cell}"`);
  return v;
}
const flag = (cell: string | undefined) => cell === "Y";
const text = (cell: string | undefined) => (cell === undefined || cell === "n/a" ? "" : cell.trim());

/** Title normalization for exact/trigram lookup: NFKC, lowercase, collapsed whitespace (version onet-title-v1). */
export function normalizeTitle(title: string): string {
  return title.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export const occupationId = (soc: string) => `onet:${soc}`;
export const elementId = (id: string) => `onet:${id}`;

const ScaleSchema = z.object({ id: z.string().min(1), name: z.string().min(1), min: z.number(), max: z.number() }).refine((s) => s.max > s.min);
export type OnetScale = z.infer<typeof ScaleSchema>;

export interface OnetOccupation { code: string; title: string; description: string; majorGroup: string; minorGroup: string; zone: number | null; zoneScale: string | null }
export interface OnetElementRecord { id: string; kind: (typeof REQUIREMENT_FILES)[number]; name: string; description: string | null }
export interface OnetRequirement {
  occupationCode: string; elementId: string; sourceRecordId: string;
  rawImportance: number | null; rawLevel: number | null; importanceScale: string; levelScale: string;
  normalizedWeight: number | null; requiredLevel: number | null; suppressed: boolean; notRelevant: boolean;
}
export interface OnetTitle { occupationCode: string; title: string; normalized: string; kind: "primary" | "alternate" | "reported" }
export interface OnetTask { occupationCode: string; taskId: string; statement: string }
export type OnetFactKind = "education" | "training-experience" | "interests" | "work-context" | "related-occupations" | "emerging-tasks";
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export interface OnetFact { occupationCode: string; kind: OnetFactKind; payload: { [key: string]: Json }; observedPeriod: string | null }

/**
 * Per-file row accounting. Every data row is either `imported` (kept, possibly merged into one record) or counted under
 * `unknownOccupation` / `duplicate` / title `missingValue`. `missingValue`, `suppressed` and `notRelevant` also count
 * imported rows whose value is n/a or whose source flag is Y; those rows stay in the database, flagged.
 */
export interface FileAccount { rows: number; imported: number; unknownOccupation: number; missingValue: number; suppressed: number; notRelevant: number; duplicate: number }

export interface OnetRelease {
  version: string;
  releaseLabel: string;
  scales: OnetScale[];
  jobZones: { zone: number; name: string }[];
  occupations: OnetOccupation[];
  elements: OnetElementRecord[];
  requirements: OnetRequirement[];
  titles: OnetTitle[];
  tasks: OnetTask[];
  facts: OnetFact[];
  accounts: Partial<Record<OnetFileKey, FileAccount>>;
}

const account = (rows: number): FileAccount => ({ rows, imported: 0, unknownOccupation: 0, missingValue: 0, suppressed: 0, notRelevant: 0, duplicate: 0 });

/** Reads "O*NET 31.0 Database" / "August 2026 Release" from Read Me.txt. */
export function parseReadMe(readMe: string): { version: string; releaseLabel: string } {
  const [first = "", second = ""] = readMe.replace(/^﻿/, "").split(/\r?\n/);
  const v = /^O\*NET (\d+\.\d+) Database$/.exec(first.trim());
  const r = /^(\w+ \d{4}) Release$/.exec(second.trim());
  if (!v?.[1] || !r?.[1]) throw new OnetFormatError(`Read Me.txt: cannot read the release version ("${first.trim()}", "${second.trim()}")`);
  return { version: v[1], releaseLabel: r[1] };
}

/** Earliest–latest MM/YYYY "Date" values, as YYYY-MM, for an observed period; null when none. */
function period(dates: string[]): string | null {
  const iso = dates.map((d) => /^(\d{2})\/(\d{4})$/.exec(d)).flatMap((m) => (m ? [`${m[2]}-${m[1]}`] : [])).sort();
  if (iso.length === 0) return null;
  return iso[0] === iso[iso.length - 1] ? (iso[0] ?? null) : `${iso[0]}/${iso[iso.length - 1]}`;
}

export function buildRelease(files: OnetFiles): OnetRelease {
  const rows = <K extends OnetFileKey>(key: K) => {
    const spec = ONET_FILES[key];
    if (spec.header === null) throw new OnetFormatError(`${spec.name} is not tabular`);
    return parseTsv(files(key), spec.name, spec.header);
  };
  const { version, releaseLabel } = parseReadMe(files("readMe"));
  const accounts: Partial<Record<OnetFileKey, FileAccount>> = {};

  // Scales and zones come from the release's own reference files.
  const scales = rows("scales").map((r) => ScaleSchema.parse({ id: r["Scale ID"], name: r["Scale Name"], min: Number(r.Minimum), max: Number(r.Maximum) }));
  const scaleById = new Map(scales.map((s) => [s.id, s]));
  const jobZones = rows("jobZoneReference").map((r, i) => {
    const zone = num(r["Job Zone"], `${ONET_FILES.jobZoneReference.name} line ${i + 2}`);
    if (zone === null || !Number.isInteger(zone)) throw new OnetFormatError(`Job Zone Reference.txt: line ${i + 2} has no integer zone`);
    return { zone, name: text(r.Name) };
  });
  const validZones = new Set(jobZones.map((z) => z.zone));
  const zoneScale = `onet-${version}:job-zone`;

  // Occupations.
  const occRows = rows("occupations");
  const occAcc = (accounts.occupations = account(occRows.length));
  const occupations = new Map<string, OnetOccupation>();
  for (const [i, r] of occRows.entries()) {
    const soc = r["O*NET-SOC Code"] ?? "";
    if (!SOC.test(soc)) throw new OnetFormatError(`Occupation Data.txt: line ${i + 2} has an invalid O*NET-SOC code "${soc}"`);
    if (occupations.has(soc)) { occAcc.duplicate++; continue; }
    occupations.set(soc, {
      code: occupationId(soc), title: text(r.Title), description: text(r.Description),
      majorGroup: `${soc.slice(0, 2)}-0000`, minorGroup: `${soc.slice(0, 4)}000`, zone: null, zoneScale: null,
    });
    occAcc.imported++;
  }
  const known = (soc: string, acc: FileAccount) => {
    if (occupations.has(soc)) return true;
    acc.unknownOccupation++;
    return false;
  };

  const zoneRows = rows("jobZones");
  const zoneAcc = (accounts.jobZones = account(zoneRows.length));
  for (const [i, r] of zoneRows.entries()) {
    const soc = r["O*NET-SOC Code"] ?? "";
    if (!known(soc, zoneAcc)) continue;
    const zone = num(r["Job Zone"], `${ONET_FILES.jobZones.name} line ${i + 2}`);
    if (zone === null || !validZones.has(zone)) { zoneAcc.missingValue++; continue; }
    const occ = occupations.get(soc);
    if (!occ || occ.zone !== null) { zoneAcc.duplicate++; continue; }
    occ.zone = zone;
    occ.zoneScale = zoneScale;
    zoneAcc.imported++;
  }

  // Descriptor requirements: one record per (occupation, element) pairing its IM and LV rows.
  const descriptions = new Map(rows("contentModel").map((r) => [r["Element ID"] ?? "", text(r.Description) || null]));
  const elements = new Map<string, OnetElementRecord>();
  const requirements: OnetRequirement[] = [];
  for (const key of REQUIREMENT_FILES) {
    const fileName = ONET_FILES[key].name;
    const data = rows(key);
    const acc = (accounts[key] = account(data.length));
    const groups = new Map<string, { soc: string; element: string; name: string; im: number | null; lv: number | null; suppressed: boolean; notRelevant: boolean; seen: Set<string> }>();
    for (const [i, r] of data.entries()) {
      const soc = r["O*NET-SOC Code"] ?? "";
      const element = r["Element ID"] ?? "";
      const scale = r["Scale ID"] ?? "";
      if (!ELEMENT.test(element)) throw new OnetFormatError(`${fileName}: line ${i + 2} has an invalid element ID "${element}"`);
      if (scale !== "IM" && scale !== "LV") throw new OnetFormatError(`${fileName}: line ${i + 2} has unexpected scale "${scale}"`);
      if (!scaleById.has(scale)) throw new OnetFormatError(`${fileName}: scale ${scale} is missing from Scales Reference.txt`);
      if (!known(soc, acc)) continue;
      const k = `${soc}\t${element}`;
      const g = groups.get(k) ?? { soc, element, name: text(r["Element Name"]), im: null, lv: null, suppressed: false, notRelevant: false, seen: new Set<string>() };
      groups.set(k, g);
      if (g.seen.has(scale)) { acc.duplicate++; continue; }
      g.seen.add(scale);
      const value = num(r["Data Value"], `${fileName} line ${i + 2}`);
      if (value === null) acc.missingValue++;
      if (flag(r["Recommend Suppress"])) acc.suppressed++;
      if (flag(r["Not Relevant"])) acc.notRelevant++;
      if (scale === "IM") g.im = value; else g.lv = value;
      g.suppressed ||= flag(r["Recommend Suppress"]);
      g.notRelevant ||= flag(r["Not Relevant"]);
      acc.imported++;
    }
    const im = scaleById.get("IM");
    const lv = scaleById.get("LV");
    if (!im || !lv) throw new OnetFormatError("Scales Reference.txt lacks IM or LV");
    for (const g of groups.values()) {
      const id = elementId(g.element);
      if (!elements.has(id)) elements.set(id, { id, kind: key, name: g.name, description: descriptions.get(g.element) ?? null });
      requirements.push({
        occupationCode: occupationId(g.soc), elementId: id, sourceRecordId: `${key}:${g.element}`,
        rawImportance: g.im, rawLevel: g.lv, importanceScale: "IM", levelScale: "LV",
        normalizedWeight: normalizeOnScale(g.im, im), requiredLevel: normalizeOnScale(g.lv, lv),
        suppressed: g.suppressed, notRelevant: g.notRelevant,
      });
    }
  }

  // Titles: primary > alternate (job + short title) > reported; first occurrence of a normalized title wins.
  const titles = new Map<string, OnetTitle>();
  // A row is imported when at least one of its titles is new; otherwise duplicate (missingValue when all blank).
  const addTitles = (soc: string, candidates: string[], kind: OnetTitle["kind"], acc: FileAccount) => {
    const usable = candidates.map((t) => ({ title: t.trim(), normalized: normalizeTitle(t) })).filter((t) => t.normalized !== "");
    if (usable.length === 0) { acc.missingValue++; return; }
    let added = false;
    for (const t of usable) {
      const key = `${soc}\t${t.normalized}`;
      if (titles.has(key)) continue;
      titles.set(key, { occupationCode: occupationId(soc), ...t, kind });
      added = true;
    }
    if (added) acc.imported++; else acc.duplicate++;
  };
  for (const [soc, o] of occupations) addTitles(soc, [o.title], "primary", account(1)); // one per occupation; counted under occupations
  const jtRows = rows("jobTitles");
  const jtAcc = (accounts.jobTitles = account(jtRows.length));
  for (const r of jtRows) {
    const soc = r["O*NET-SOC Code"] ?? "";
    if (known(soc, jtAcc)) addTitles(soc, [text(r["Job Title"]), text(r["Short Title"])], "alternate", jtAcc);
  }
  // Reported titles: in 31.0 every one also appears in Job Titles, so they are counted as duplicates (verified on import).
  const rtRows = rows("reportedTitles");
  const rtAcc = (accounts.reportedTitles = account(rtRows.length));
  for (const r of rtRows) {
    const soc = r["O*NET-SOC Code"] ?? "";
    if (known(soc, rtAcc)) addTitles(soc, [text(r["Reported Job Title"])], "reported", rtAcc);
  }

  // Tasks.
  const taskRows = rows("tasks");
  const taskAcc = (accounts.tasks = account(taskRows.length));
  const tasks = new Map<string, OnetTask>();
  for (const r of taskRows) {
    const soc = r["O*NET-SOC Code"] ?? "";
    if (!known(soc, taskAcc)) continue;
    const taskId = text(r["Task ID"]);
    const statement = text(r.Task);
    if (!taskId || !statement) { taskAcc.missingValue++; continue; }
    const key = `${soc}\t${taskId}`;
    if (tasks.has(key)) { taskAcc.duplicate++; continue; }
    tasks.set(key, { occupationCode: occupationId(soc), taskId, statement });
    taskAcc.imported++;
  }

  // Supporting facts: one record per occupation and kind, with the source's own date range as observed period.
  const facts: OnetFact[] = [];
  const grouped = (key: OnetFileKey, data: Record<string, string>[]) => {
    const acc = (accounts[key] = account(data.length));
    const bySoc = new Map<string, Record<string, string>[]>();
    for (const r of data) {
      const soc = r["O*NET-SOC Code"] ?? "";
      if (!known(soc, acc)) continue;
      const list = bySoc.get(soc) ?? [];
      list.push(r);
      bySoc.set(soc, list);
      acc.imported++;
    }
    return { acc, bySoc };
  };
  const labels = (key: "educationCategories" | "trainingCategories") =>
    new Map(rows(key).map((r) => [`${r["Element ID"]}\t${r["Scale ID"]}\t${r.Category}`, text(r["Category Description"])]));

  // Category-rated files: element → scale → value (no category) or category → percent. Flags kept per element.
  const categoryFact = (key: "education" | "training" | "workContext", kind: OnetFactKind, labelMap: Map<string, string> | null) => {
    const fileName = ONET_FILES[key].name;
    const { acc, bySoc } = grouped(key, rows(key));
    for (const [soc, list] of bySoc) {
      const where = `${fileName} (${soc})`;
      const els = new Map<string, { id: string; name: string; suppressed: boolean; notRelevant: boolean; scales: Record<string, number | null | Record<string, { value: number | null; label?: string }>> }>();
      for (const r of list) {
        const id = r["Element ID"] ?? "";
        const scale = r["Scale ID"] ?? "";
        if (!scaleById.has(scale)) throw new OnetFormatError(`${fileName}: scale ${scale} is missing from Scales Reference.txt`);
        const e = els.get(id) ?? { id: elementId(id), name: text(r["Element Name"]), suppressed: false, notRelevant: false, scales: {} };
        els.set(id, e);
        const value = num(r["Data Value"], where);
        if (value === null) acc.missingValue++;
        if (flag(r["Recommend Suppress"])) { e.suppressed = true; acc.suppressed++; }
        if (flag(r["Not Relevant"])) { e.notRelevant = true; acc.notRelevant++; }
        const category = text(r.Category);
        if (!category) { e.scales[scale] = value; continue; }
        const bucket = e.scales[scale];
        const cats = bucket !== null && typeof bucket === "object" ? bucket : (e.scales[scale] = {});
        const label = labelMap?.get(`${id}\t${scale}\t${category}`);
        cats[category] = label ? { value, label } : { value };
      }
      facts.push({ occupationCode: occupationId(soc), kind, payload: { elements: [...els.values()] }, observedPeriod: period(list.map((r) => r.Date ?? "")) });
    }
  };
  categoryFact("education", "education", labels("educationCategories"));
  categoryFact("training", "training-experience", labels("trainingCategories"));
  categoryFact("workContext", "work-context", null);

  {
    const { acc, bySoc } = grouped("interests", rows("interests"));
    for (const [soc, list] of bySoc) {
      const ratings = list.map((r) => {
        const value = num(r["Data Value"], `${ONET_FILES.interests.name} (${soc})`);
        if (value === null) acc.missingValue++;
        return { id: elementId(r["Element ID"] ?? ""), name: text(r["Element Name"]), scale: r["Scale ID"] ?? "", value };
      });
      facts.push({ occupationCode: occupationId(soc), kind: "interests", payload: { ratings }, observedPeriod: period(list.map((r) => r.Date ?? "")) });
    }
  }
  {
    const { acc, bySoc } = grouped("related", rows("related"));
    for (const [soc, list] of bySoc) {
      const related = list.flatMap((r) => {
        const to = r["Related O*NET-SOC Code"] ?? "";
        if (!occupations.has(to)) { acc.unknownOccupation++; acc.imported--; return []; }
        return [{ code: occupationId(to), tier: text(r["Relatedness Tier"]), index: num(r.Index, `${ONET_FILES.related.name} (${soc})`) }];
      });
      facts.push({ occupationCode: occupationId(soc), kind: "related-occupations", payload: { related }, observedPeriod: null });
    }
  }
  {
    const { bySoc } = grouped("emergingTasks", rows("emergingTasks"));
    for (const [soc, list] of bySoc) {
      const tasksOut = list.map((r) => ({ task: text(r.Task), category: text(r.Category), originalTaskId: text(r["Original Task ID"]) || null, originalTask: text(r["Original Task"]) || null, date: text(r.Date) }));
      facts.push({ occupationCode: occupationId(soc), kind: "emerging-tasks", payload: { tasks: tasksOut }, observedPeriod: period(list.map((r) => r.Date ?? "")) });
    }
  }

  return {
    version, releaseLabel, scales, jobZones,
    occupations: [...occupations.values()],
    elements: [...elements.values()],
    requirements, titles: [...titles.values()], tasks: [...tasks.values()], facts, accounts,
  };
}
