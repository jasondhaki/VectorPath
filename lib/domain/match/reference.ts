import { z } from "zod";
import type { ScoredRequirement } from "@/types/scoring";
import { buildRoleRequirements, normalizeOnScale, type DescriptorRow } from "../scoring/requirements";

// Decoder for the committed public reference file (public/reference/core.json, built offline by seed-reference).
// Raw O*NET values are stored ×100 as integers and normalized here with the release's own scales.

export const SECTORS = ["agriculture", "industry", "manufacturing", "services"] as const;
export type Sector = (typeof SECTORS)[number];
export const TIERS = ["Primary-Short", "Primary-Long", "Supplemental"] as const;
export type Tier = (typeof TIERS)[number];

const int = z.number().int().nonnegative();
const scale = z.object({ min: z.number(), max: z.number() });
export const CoreFileSchema = z.object({
  onetVersion: z.string(),
  builtOn: z.iso.date(),
  softwareRule: z.string(),
  importanceScale: scale,
  levelScale: scale,
  /** [id, name, category] */
  elements: z.array(z.tuple([z.string(), z.string(), z.enum(["essential", "transferable", "knowledge"])])),
  /** [id, name] */
  software: z.array(z.tuple([z.string(), z.string()])),
  roles: z.array(z.object({
    soc: z.string(),
    title: z.string(),
    zone: z.number().int().nullable(),
    /** Index into SECTORS. */
    sector: int,
    green: z.literal(1).optional(),
    /** Importance and level ×100 per element, in `elements` order; 0 = suppressed, not relevant or not rated. */
    im: z.array(int),
    lv: z.array(int),
    /** Software index, negative-free; hot flag is the second value. */
    sw: z.array(z.tuple([int, z.union([z.literal(0), z.literal(1)])])),
    /** [role index, tier index, learning hours assuming full competence in this role] */
    rel: z.array(z.tuple([int, int, z.number().nonnegative()])),
  })),
});
export type CoreFile = z.infer<typeof CoreFileSchema>;

export interface RefSkill { id: string; name: string; category: ScoredRequirement["category"] }
export interface RefRole {
  soc: string;
  title: string;
  zone: number | null;
  sector: Sector;
  green: boolean;
  /** SOC minor group (diversity cap) and major group (non-linear moves). */
  minorGroup: string;
  majorGroup: string;
  requirements: ScoredRequirement[];
  /** Normalized source level of every usable descriptor, including those below the importance threshold. */
  descriptorLevels: { id: string; level: number }[];
  related: { soc: string; tier: Tier; hours: number }[];
}
export interface Reference {
  onetVersion: string;
  builtOn: string;
  zoneScale: string;
  skills: ReadonlyMap<string, RefSkill>;
  roles: ReadonlyMap<string, RefRole>;
}

export function decodeReference(file: CoreFile): Reference {
  const skills = new Map<string, RefSkill>();
  for (const [id, name, category] of file.elements) skills.set(id, { id, name, category });
  for (const [id, name] of file.software) skills.set(id, { id, name, category: "software" });
  const roles = new Map<string, RefRole>();
  for (const r of file.roles) {
    if (r.im.length !== file.elements.length || r.lv.length !== file.elements.length) throw new RangeError(`${r.soc}: rating vector length`);
    const rows: DescriptorRow[] = file.elements.map(([id, , category], i) => {
      const im = r.im[i] ?? 0;
      return {
        id, category,
        importance: im / 100, importanceScale: file.importanceScale,
        level: (r.lv[i] ?? 0) / 100, levelScale: file.levelScale,
        suppressed: im === 0, sourceRef: `onet-${file.onetVersion}`,
      };
    });
    const set = buildRoleRequirements(rows, r.sw.map(([i, hot]) => {
      const sw = file.software[i];
      if (!sw) throw new RangeError(`${r.soc}: unknown software index ${i}`);
      return { id: sw[0], hot: hot === 1, inDemand: true, sourceRef: `onet-${file.onetVersion}` };
    }));
    const sector = SECTORS[r.sector];
    if (!sector) throw new RangeError(`${r.soc}: unknown sector`);
    roles.set(r.soc, {
      soc: r.soc, title: r.title, zone: r.zone, sector, green: r.green === 1,
      minorGroup: r.soc.slice(0, 4), majorGroup: r.soc.slice(0, 2),
      requirements: set.kind === "scorable" ? set.requirements : [],
      descriptorLevels: rows.flatMap((d) => {
        const level = d.suppressed ? null : normalizeOnScale(d.level, d.levelScale);
        return level === null || level <= 0 ? [] : [{ id: d.id, level }];
      }),
      related: r.rel.map(([i, t, hours]) => {
        const to = file.roles[i];
        const tier = TIERS[t];
        if (!to || !tier) throw new RangeError(`${r.soc}: bad related role`);
        return { soc: to.soc, tier, hours };
      }),
    });
  }
  return { onetVersion: file.onetVersion, builtOn: file.builtOn, zoneScale: `onet-${file.onetVersion}:job-zone`, skills, roles };
}
