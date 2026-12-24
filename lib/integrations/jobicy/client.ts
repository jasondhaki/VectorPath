import "server-only";
import { z } from "zod";
import type { Country } from "@/lib/domain/match/engine";
import type { JobAd } from "@/lib/domain/match/jobs";

// Public remote-job feed, no key (https://jobicy.com/api/jobs, terms checked 2026-12-24): credit Jobicy, keep its URLs,
// cache, and poll at most hourly. Only a country is ever sent. Nothing about a visitor is.

const GEO: Readonly<Record<Country, string>> = { BD: "bangladesh", IN: "india", GB: "uk", US: "usa" };
const REFRESH_SECONDS = 6 * 60 * 60;

const Item = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  url: z.url().refine((u) => new URL(u).protocol === "https:" && new URL(u).hostname === "jobicy.com"),
  jobTitle: z.string().min(1), companyName: z.string().min(1), jobGeo: z.string(), pubDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  expiryDate: z.string().optional(),
  salaryMin: z.coerce.number().positive().optional().catch(undefined), salaryMax: z.coerce.number().positive().optional().catch(undefined),
  salaryCurrency: z.string().optional().catch(undefined), salaryPeriod: z.string().optional().catch(undefined),
});

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (s: string) => s.replace(/&(?:#(\d{1,6})|(\w+));/g, (all, n: string | undefined, name: string | undefined) =>
  n ? String.fromCodePoint(Math.min(Number(n), 0x10ffff)) : (ENTITIES[name ?? ""] ?? all)).trim();

/** Turns the feed into ads; unreadable or expired entries are dropped. */
export function parseJobicy(json: unknown, now: Date): JobAd[] {
  return z.object({ jobs: z.array(z.unknown()) }).parse(json).jobs.flatMap((raw) => {
    const r = Item.safeParse(raw);
    if (!r.success) return [];
    const j = r.data;
    if (j.expiryDate && new Date(j.expiryDate).getTime() < now.getTime()) return [];
    const regions = plain(j.jobGeo).replace(/\s+/g, " ");
    const pay = j.salaryMin && j.salaryCurrency && j.salaryPeriod ? { min: j.salaryMin, max: j.salaryMax ?? null, currency: j.salaryCurrency, period: j.salaryPeriod } : null;
    return [{ id: j.id, url: j.url, title: plain(j.jobTitle), company: plain(j.companyName), openTo: regions, posted: j.pubDate.slice(0, 10), pay }];
  });
}

export async function fetchJobicy(country: Country, now: Date) {
  const res = await fetch(`https://jobicy.com/api/jobs?count=100&geo=${GEO[country]}`, { signal: AbortSignal.timeout(10_000), next: { revalidate: REFRESH_SECONDS } });
  if (!res.ok) throw new Error(`job feed returned ${res.status}`);
  return parseJobicy(await res.json(), now);
}
