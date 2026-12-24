import { parseTsv } from "./release";

// O*NET Software Skills mapping for the demo reference (rule "onet-demand-v1"). O*NET lists up to dozens of example
// products per occupation, most of them neither common nor requested. Only rows O*NET itself flags "In Demand" become
// requirements, at most eight per occupation (hot first, then name), and the generic "Microsoft Office software" row is
// dropped when a specific Office application is also listed, so the same tool is not counted twice.

export const SOFTWARE_RULE = "onet-demand-v1";
export const MAX_SOFTWARE_PER_ROLE = 8;
const FILE = "Software Skills.txt";
const HEADER = ["O*NET-SOC Code", "Workplace Example", "Element ID", "Element Name", "Hot Technology", "In Demand"];
const OFFICE = "Microsoft Office software";
const OFFICE_APPS = new Set(["Microsoft Excel", "Microsoft Word", "Microsoft PowerPoint", "Microsoft Outlook", "Microsoft Access"]);

export interface RoleSoftware { id: string; name: string; hot: boolean }

export const softwareId = (name: string) =>
  `onet-sw:${name.toLowerCase().replace(/\+/g, "p").replace(/#/g, "sharp").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

export function mapSoftware(text: string): Map<string, RoleSoftware[]> {
  const bySoc = new Map<string, Map<string, RoleSoftware>>();
  for (const r of parseTsv(text, FILE, HEADER)) {
    if (r["In Demand"] !== "Y") continue;
    const soc = r["O*NET-SOC Code"] ?? "";
    const name = (r["Workplace Example"] ?? "").trim();
    if (!soc || !name) continue;
    const list = bySoc.get(soc) ?? new Map<string, RoleSoftware>();
    list.set(softwareId(name), { id: softwareId(name), name, hot: r["Hot Technology"] === "Y" });
    bySoc.set(soc, list);
  }
  return new Map([...bySoc].map(([soc, items]) => {
    const all = [...items.values()];
    const specific = all.some((s) => OFFICE_APPS.has(s.name));
    const kept = all
      .filter((s) => !(specific && s.name === OFFICE))
      .sort((a, b) => Number(b.hot) - Number(a.hot) || (a.name < b.name ? -1 : 1))
      .slice(0, MAX_SOFTWARE_PER_ROLE);
    return [soc, kept];
  }));
}

export const SOFTWARE_FILE = FILE;
