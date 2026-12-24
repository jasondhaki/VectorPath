// Records World Bank WDI sector growth and GEP GDP forecasts once, offline, into committed files.
// Raw responses are kept unaltered under data/fixtures/worldbank/ with provenance. No key or account is needed.
import { mkdirSync, writeFileSync } from "node:fs";
import { COUNTRIES, GEP_SERIES, mapGep, mapWdi, SECTOR_SERIES, type Sector } from "@/lib/integrations/worldbank/macro";

const API = "https://api.worldbank.org/v2";
const iso = Object.values(COUNTRIES).join(";");
const today = new Date().toISOString().slice(0, 10);
const dir = "data/fixtures/worldbank";
mkdirSync(dir, { recursive: true });

async function record(name: string, url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const json: unknown = await res.json();
  writeFileSync(`${dir}/${name}.json`, `${JSON.stringify(json)}\n`);
  return json;
}

const year = Number(today.slice(0, 4));
const urls: Record<string, string> = Object.fromEntries(Object.entries(SECTOR_SERIES).map(([k, s]) => [k, `${API}/country/${iso}/indicator/${s}?format=json&date=${year - 6}:${year}&per_page=200`]));
const gepUrl = `${API}/sources/27/country/${iso}/series/${GEP_SERIES}/data?format=json&per_page=500`;
const [gep, ...wdi] = await Promise.all([
  record("gep", gepUrl).then(mapGep),
  ...(Object.keys(SECTOR_SERIES) as Sector[]).map(async (s) => [s, mapWdi(await record(s, urls[s] ?? ""), SECTOR_SERIES[s])] as const),
]);

writeFileSync("data/reference/macro.json", `${JSON.stringify({
  recordedOn: today,
  license: "CC BY 4.0",
  wdiVintage: wdi[0]?.[1].vintage,
  gepVintage: gep.vintage,
  sectors: Object.fromEntries(wdi.map(([s, v]) => [s, v.values])),
  forecast: gep.values,
}, null, 1)}\n`);
writeFileSync(`${dir}/PROVENANCE.json`, `${JSON.stringify({ provider: "World Bank", datasets: ["WDI (source 2)", "GEP (source 27)"], license: "CC BY 4.0", recordedOn: today, modifications: "None: raw API responses.", urls: { ...urls, gep: gepUrl } }, null, 2)}\n`);
console.log(`macro recorded ${today}; WDI ${wdi[0]?.[1].vintage}, GEP ${gep.vintage}`);
