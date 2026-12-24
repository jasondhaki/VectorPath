import { readFileSync } from "node:fs";
import path from "node:path";
import "server-only";
import { z } from "zod";

// Public O*NET files read on demand by API routes. next.config.ts bundles them with those routes.

const read = (file: string): unknown => JSON.parse(readFileSync(path.join(process.cwd(), "public/reference", file), "utf8"));

let titles: Readonly<Record<string, readonly string[]>> | null = null;
/** Other job titles O*NET lists for a role. */
export function otherTitles(soc: string): readonly string[] {
  titles ??= z.record(z.string(), z.array(z.string())).parse(read("titles.json"));
  return titles[soc] ?? [];
}

const Facts = z.record(z.string(), z.object({ description: z.string(), tasks: z.array(z.string()), education: z.array(z.object({ label: z.string(), percent: z.number() })) }));
/** Callers pass only codes that exist in ROLE_TITLES, so the file name is never built from free text. */
export const roleFacts = (soc: string) => Facts.parse(read(`roles/${soc.slice(0, 2)}.json`))[soc] ?? null;
