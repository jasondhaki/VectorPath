import { readFileSync } from "node:fs";
import path from "node:path";
import "server-only";
import { z } from "zod";
import macroJson from "@/data/reference/macro.json";
import personasJson from "@/data/personas/demo.json";
import titlesJson from "@/data/reference/role-titles.json";
import { createContext, MacroFileSchema, createMatches, ProfileSchema, rankFor, type Profile } from "@/lib/domain/match/engine";
import { CoreFileSchema, decodeReference, type Reference } from "@/lib/domain/match/reference";
import { enumeratePaths, selectRoutes } from "@/lib/domain/paths/search";

// Committed public data for static pages. No database, no network, no personal data.

export const MACRO = MacroFileSchema.parse(macroJson);
export const PERSONAS: readonly Profile[] = z.array(ProfileSchema).parse(personasJson.personas);
export const ROLE_TITLES: Readonly<Record<string, string>> = titlesJson;
export const findPersona = (id: string): Profile | null => PERSONAS.find((p) => p.id === id) ?? null;

let cached: Reference | null = null;
/** Build-time only: the file is read while static pages are generated. */
function reference(): Reference {
  cached ??= decodeReference(CoreFileSchema.parse(JSON.parse(readFileSync(path.join(process.cwd(), "public/reference/core.json"), "utf8"))));
  return cached;
}

/** Real computed results for the landing page. */
export function landingPreview() {
  const ref = reference();
  return PERSONAS.map((persona) => {
    const ctx = createContext(ref, MACRO, persona);
    const set = createMatches(ctx);
    const { ranked } = rankFor(ctx, set);
    const socs = ranked.map((r) => r.candidate.result.soc);
    const green = new Set([...ref.roles.values()].filter((r) => r.green).map((r) => r.soc));
    const top = ranked[0]?.candidate.result;
    return {
      persona,
      top: top ? { title: ROLE_TITLES[top.soc] ?? top.soc, score: Math.round(top.opportunity) } : null,
      routes: selectRoutes(enumeratePaths(ref, persona, set, socs, green)).map((r) => ({
        ...r,
        hops: r.hops.map((h) => ({ ...h, title: ROLE_TITLES[h.soc] ?? h.soc, green: ref.roles.get(h.soc)?.green ?? false })),
      })),
      origin: persona.roles[0] ? (ROLE_TITLES[persona.roles[0].soc] ?? "Today") : "Today",
    };
  });
}
