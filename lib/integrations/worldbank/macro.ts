import { z } from "zod";

// World Bank WDI (source 2) and GEP (source 27) response mapper. Pure: null stays null and is never turned into zero.

export const COUNTRIES = { BD: "BGD", IN: "IND", GB: "GBR", US: "USA" } as const;
export type CountryCode = keyof typeof COUNTRIES;
export const SECTOR_SERIES = {
  agriculture: "NV.AGR.TOTL.KD.ZG",
  industry: "NV.IND.TOTL.KD.ZG",
  manufacturing: "NV.IND.MANF.KD.ZG",
  services: "NV.SRV.TOTL.KD.ZG",
} as const;
export type Sector = keyof typeof SECTOR_SERIES;
export const GEP_SERIES = "NYGDPMKTPKDZ";

const ISO3 = z.enum(["BGD", "IND", "GBR", "USA"]);
const WdiSchema = z.tuple([
  z.object({ page: z.number(), pages: z.literal(1), lastupdated: z.iso.date() }),
  z.array(z.object({ countryiso3code: ISO3, date: z.string().regex(/^\d{4}$/), value: z.number().nullable(), indicator: z.object({ id: z.string() }) })),
]);
const GepSchema = z.object({
  pages: z.literal(1),
  lastupdated: z.iso.date(),
  source: z.object({ data: z.array(z.object({ value: z.number().nullable(), variable: z.array(z.object({ concept: z.string(), id: z.string() })) })) }),
});

export interface YearValue { year: number; growthPercent: number | null }
export type ByCountry = Record<CountryCode, YearValue[]>;

const iso2 = (iso3: string): CountryCode | null => (Object.keys(COUNTRIES) as CountryCode[]).find((c) => COUNTRIES[c] === iso3) ?? null;
const empty = (): ByCountry => ({ BD: [], IN: [], GB: [], US: [] });
const sorted = (m: ByCountry): ByCountry => {
  for (const list of Object.values(m)) list.sort((a, b) => a.year - b.year);
  return m;
};

export function mapWdi(json: unknown, series: string): { vintage: string; values: ByCountry } {
  const [meta, rows] = WdiSchema.parse(json);
  const values = empty();
  for (const r of rows) {
    if (r.indicator.id !== series) throw new Error(`WDI returned ${r.indicator.id}, expected ${series}`);
    const c = iso2(r.countryiso3code);
    if (c) values[c].push({ year: Number(r.date), growthPercent: r.value });
  }
  return { vintage: meta.lastupdated, values: sorted(values) };
}

export function mapGep(json: unknown): { vintage: string; values: ByCountry } {
  const parsed = GepSchema.parse(json);
  const values = empty();
  for (const r of parsed.source.data) {
    const get = (concept: string) => r.variable.find((v) => v.concept === concept)?.id;
    const c = iso2(get("Country") ?? "");
    const year = Number(get("Time"));
    if (get("Series") !== GEP_SERIES || !Number.isInteger(year)) throw new Error("unexpected GEP series or year");
    if (c) values[c].push({ year, growthPercent: r.value });
  }
  return { vintage: parsed.lastupdated, values: sorted(values) };
}
