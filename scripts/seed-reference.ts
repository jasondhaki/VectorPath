// Builds the committed public reference used by the browser: O*NET ratings, in-demand tools, related roles with
// precomputed learning hours, and per-group role details. Offline; reads the git-ignored O*NET release in data/raw/.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodeReference, SECTORS, TIERS, type CoreFile, type Reference } from "@/lib/domain/match/reference";
import { moveWorkload } from "@/lib/domain/match/engine";
import { WEIGHTS } from "@/lib/domain/scoring/weights";
import { loadReleaseDir } from "@/lib/integrations/onet/files";
import { buildRelease, ONET_FILES, parseTsv } from "@/lib/integrations/onet/release";
import { mapSoftware, SOFTWARE_FILE, SOFTWARE_RULE } from "@/lib/integrations/onet/software";

const DIR = "data/raw/onet/31.0/extracted/db_31_0_text";
const { files } = loadReleaseDir(DIR);
const rel = buildRelease(files);
const bare = (code: string) => code.replace(/^onet:/, "");
const need = <T>(v: T | undefined, what: string): T => {
  if (v === undefined) throw new Error(`missing ${what}`);
  return v;
};

const sectorMap = JSON.parse(readFileSync("data/config/sector-map.json", "utf8")) as { default: string; prefixes: Record<string, string> };
const green = new Set((JSON.parse(readFileSync("data/config/green-roles.json", "utf8")) as { roles: string[] }).roles);
const sectorOf = (soc: string) => {
  const hit = Object.keys(sectorMap.prefixes).filter((p) => soc.startsWith(p)).sort((a, b) => b.length - a.length)[0];
  const i = (SECTORS as readonly string[]).indexOf(hit ? need(sectorMap.prefixes[hit], hit) : sectorMap.default);
  if (i < 0) throw new Error(`unknown sector for ${soc}`);
  return i;
};

const elements = rel.elements.map((e) => ({ ...e }));
const elIndex = new Map(elements.map((e, i) => [e.id, i]));
const rated = new Set(rel.requirements.map((r) => r.occupationCode));
const occs = rel.occupations.filter((o) => rated.has(o.code));
const roleIndex = new Map(occs.map((o, i) => [o.code, i]));
for (const g of green) if (!roleIndex.has(`onet:${g}`)) throw new Error(`green role ${g} has no ratings in O*NET ${rel.version}`);

const software = mapSoftware(readFileSync(path.join(DIR, SOFTWARE_FILE), "utf8"));
const swList = [...new Map([...software.values()].flat().map((s) => [s.id, s.name]))].sort(([a], [b]) => (a < b ? -1 : 1));
const swIndex = new Map(swList.map(([id], i) => [id, i]));

const im = new Map(occs.map((o) => [o.code, elements.map(() => 0)]));
const lv = new Map(occs.map((o) => [o.code, elements.map(() => 0)]));
for (const r of rel.requirements) {
  if (r.suppressed || r.notRelevant || r.rawImportance === null || r.rawLevel === null) continue;
  const i = need(elIndex.get(r.elementId), r.elementId);
  need(im.get(r.occupationCode), r.occupationCode)[i] = Math.round(r.rawImportance * 100);
  need(lv.get(r.occupationCode), r.occupationCode)[i] = Math.round(r.rawLevel * 100);
}
const relatedOf = new Map(rel.facts.filter((f) => f.kind === "related-occupations").map((f) => [f.occupationCode, f.payload.related as { code: string; tier: string }[]]));
const scaleOf = (id: string) => { const s = need(rel.scales.find((x) => x.id === id), `scale ${id}`); return { min: s.min, max: s.max }; };

const core: CoreFile = {
  onetVersion: rel.version,
  builtOn: new Date().toISOString().slice(0, 10),
  softwareRule: SOFTWARE_RULE,
  importanceScale: scaleOf("IM"),
  levelScale: scaleOf("LV"),
  elements: elements.map((e) => [e.id, e.name, e.kind]),
  software: swList,
  roles: occs.map((o) => ({
    soc: bare(o.code), title: o.title, zone: o.zone, sector: sectorOf(bare(o.code)),
    ...(green.has(bare(o.code)) ? { green: 1 as const } : {}),
    im: need(im.get(o.code), o.code), lv: need(lv.get(o.code), o.code),
    sw: (software.get(bare(o.code)) ?? []).map((s) => [need(swIndex.get(s.id), s.id), s.hot ? 1 : 0] as [number, 0 | 1]),
    rel: (relatedOf.get(o.code) ?? []).flatMap((r): [number, number, number][] => {
      const i = roleIndex.get(r.code);
      const t = (TIERS as readonly string[]).indexOf(r.tier);
      if (t < 0) throw new Error(`unknown relatedness tier ${r.tier}`);
      return i === undefined ? [] : [[i, t, 0]];
    }),
  })),
};

// §8.3: later path edges assume the reference profile of the previous role (its descriptor levels, tools at 0.50).
const ref: Reference = decodeReference(core);
for (const role of core.roles) {
  const from = need(ref.roles.get(role.soc), role.soc);
  for (const edge of role.rel) {
    const to = need(ref.roles.get(need(core.roles[edge[0]], "edge").soc), "edge role");
    const move = moveWorkload(from, to, WEIGHTS.workload.weeklyHours.default);
    if (move) edge[2] = Math.round(move.workload.totalHours * 10) / 10;
  }
}

mkdirSync("public/reference/roles", { recursive: true });
writeFileSync("public/reference/core.json", JSON.stringify(core));

// Role titles: server-side existence check and page titles.
writeFileSync("data/reference/role-titles.json", `${JSON.stringify(Object.fromEntries(core.roles.map((r) => [r.soc, r.title])), null, 0)}\n`);
// Alternative titles people actually report, for the role picker.
const reported = new Map<string, string[]>();
for (const r of parseTsv(files("reportedTitles"), ONET_FILES.reportedTitles.name, ONET_FILES.reportedTitles.header)) {
  const soc = r["O*NET-SOC Code"] ?? "";
  if (roleIndex.has(`onet:${soc}`)) reported.set(soc, [...(reported.get(soc) ?? []), r["Reported Job Title"] ?? ""]);
}
writeFileSync("public/reference/titles.json", JSON.stringify(Object.fromEntries(reported)));

// Role details, one file per SOC major group.
const tasks = new Map<string, string[]>();
for (const t of rel.tasks) tasks.set(t.occupationCode, [...(tasks.get(t.occupationCode) ?? []), t.statement]);
type EduElement = { id: string; suppressed: boolean; scales: Record<string, Record<string, { value: number | null; label?: string }>> };
const education = new Map(rel.facts.filter((f) => f.kind === "education").map((f) => {
  const el = (f.payload.elements as unknown as EduElement[]).find((e) => e.id === "onet:2.D.1");
  const rows = Object.values(el?.scales.RL ?? {}).flatMap((c) => (c.value && c.label ? [{ label: c.label, percent: c.value }] : []));
  return [f.occupationCode, rows.sort((a, b) => b.percent - a.percent).slice(0, 3)];
}));
const groups = new Map<string, Record<string, unknown>>();
for (const o of occs) {
  const soc = bare(o.code);
  const g = groups.get(soc.slice(0, 2)) ?? {};
  g[soc] = { description: o.description, tasks: (tasks.get(o.code) ?? []).slice(0, 6), education: education.get(o.code) ?? [] };
  groups.set(soc.slice(0, 2), g);
}
for (const [g, body] of groups) writeFileSync(`public/reference/roles/${g}.json`, JSON.stringify(body));
console.log(`roles ${core.roles.length}, elements ${core.elements.length}, tools ${core.software.length}, edges ${core.roles.reduce((n, r) => n + r.rel.length, 0)}`);
