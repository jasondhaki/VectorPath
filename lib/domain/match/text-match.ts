import type { Reference } from "./reference";

// Local text matching for pasted CVs and job descriptions (architecture §12.2). Exact name/alias matching with exact
// quote spans; every hit is a candidate the person must confirm. Nothing here calls a model or leaves the device.

export interface TextCandidate { id: string; name: string; start: number; end: number; quote: string }

const VENDOR = /^(?:Microsoft|Adobe|Autodesk|Oracle|Atlassian|Google|IBM|Apache|ESRI|Intuit|Bentley|The MathWorks|Dassault Systemes)\s+/;
// Everyday English words: only accepted with their vendor prefix ("Microsoft Word", "MS Word").
const AMBIGUOUS = new Set(["word", "access", "teams", "outlook", "project", "office", "meet", "analytics", "photos", "drive", "docs", "windows", "edge", "excel at"]);
// Names this short are only accepted as list items ("Python, R, SQL"), never inside prose.
const MIN_FREE_LENGTH = 3;

export function aliasesOf(name: string): string[] {
  const out = new Set([name]);
  const base = name.replace(/\s+(?:software|systems?)$/i, "");
  out.add(base);
  const bare = base.replace(VENDOR, "");
  if (bare !== base) {
    if (!AMBIGUOUS.has(bare.toLowerCase())) out.add(bare);
    if (/^Microsoft\s/.test(base)) out.add(`MS ${bare}`);
  }
  // "Structured query language SQL" → "SQL"
  const acronym = /\s([A-Z][A-Z0-9]{1,5})$/.exec(base)?.[1];
  if (acronym) out.add(acronym);
  return [...out];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function pattern(alias: string): RegExp {
  const body = escape(alias).replace(/\s+/g, "\\s+");
  if (alias.length < MIN_FREE_LENGTH) return new RegExp(`(?<=(?:^|[,;|/•:(]) *)${body}(?= *(?:$|[,;|/)]))`, "m");
  // Acronyms and other all-caps names stay case-sensitive so "SAS" does not match "sas".
  const flags = alias === alias.toUpperCase() ? "" : "i";
  return new RegExp(`(?<![\\p{L}\\p{N}+#])${body}(?![\\p{L}\\p{N}+#])`, `u${flags}`);
}

/** The sentence or line around a hit, trimmed to a readable length; always an exact slice of the text. */
function quoteAround(text: string, start: number, end: number): string {
  const from = Math.max(text.lastIndexOf("\n", start - 1) + 1, start - 90);
  const nl = text.indexOf("\n", end);
  return text.slice(from, Math.min(nl === -1 ? text.length : nl, end + 90)).trim();
}

export function matchText(ref: Reference, text: string): TextCandidate[] {
  const hits: TextCandidate[] = [];
  for (const s of ref.skills.values()) {
    let best: { start: number; end: number } | null = null;
    for (const alias of aliasesOf(s.name)) {
      const m = pattern(alias).exec(text);
      if (m && (best === null || m.index < best.start)) best = { start: m.index, end: m.index + m[0].length };
    }
    if (best) hits.push({ id: s.id, name: s.name, ...best, quote: quoteAround(text, best.start, best.end) });
  }
  // Drop a hit lying strictly inside a longer one ("SQL" inside "Microsoft SQL Server").
  return hits
    .filter((h) => !hits.some((o) => o !== h && o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start))
    .sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
}

export interface TitleCandidate { soc: string; title: string; via: string; quote: string }
const MAX_TITLES = 6;

/** Job titles named in the text, matched against official and alternative O*NET titles. Suggestions only: the person confirms each. */
export function matchTitles(ref: Reference, titles: Readonly<Record<string, readonly string[]>>, text: string): TitleCandidate[] {
  const lower = text.toLowerCase();
  const word = /[\p{L}\p{N}]/u;
  const hits: { soc: string; title: string; via: string; at: number }[] = [];
  for (const role of ref.roles.values()) {
    let best: { via: string; at: number } | null = null;
    for (const name of [role.title, ...(titles[role.soc] ?? [])]) {
      // "Chief Executive Officer (CEO)" is matched by its words. One-word titles ("Driver", "Manager") are too vague to suggest.
      const via = name.replace(/\s*\([^)]*\)/g, "").trim();
      if (!/\s/.test(via)) continue;
      const needle = via.toLowerCase();
      for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, at + 1)) {
        if (word.test(lower[at - 1] ?? "") || word.test(lower[at + needle.length] ?? "")) continue;
        if (best === null || via.length > best.via.length) best = { via, at };
        break;
      }
    }
    if (best) hits.push({ soc: role.soc, title: role.title, ...best });
  }
  return hits
    // "Maintenance Technician" inside "Industrial Maintenance Technician" is the same mention: keep the more specific one.
    .filter((h) => !hits.some((o) => o.via.length > h.via.length && o.at <= h.at && o.at + o.via.length >= h.at + h.via.length))
    .sort((a, b) => a.at - b.at || (a.soc < b.soc ? -1 : 1))
    .slice(0, MAX_TITLES)
    .map(({ soc, title, via, at }) => ({ soc, title, via, quote: quoteAround(text, at, at + via.length) }));
}
