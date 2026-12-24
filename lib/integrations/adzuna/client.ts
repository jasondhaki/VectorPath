import "server-only";
import { unstable_cache } from "next/cache";
import { z } from "zod";
import { getEnv } from "@/lib/config/env";
import type { LocalAd } from "@/lib/domain/match/jobs";
import { DAY, MINUTE, RecentUse } from "@/lib/session/window";

// Adzuna job search (https://developer.adzuna.com/docs/search, terms checked 2026-12-25). Free use covers showing ads and
// Jobsworth salary estimates with their labels, to everyone, with links. Publishing counts or average pay needs a
// commercial licence, so `count` and `mean` in the response are never read. Only a country and a job title are sent.

export const ADZUNA_COUNTRIES = { IN: "in", GB: "gb", US: "us" } as const;
export type AdzunaCountry = keyof typeof ADZUNA_COUNTRIES;
export class AdzunaBusy extends Error {}

const REFRESH_SECONDS = 12 * 60 * 60;
const HOST = /(^|\.)adzuna\.(co\.uk|com|in)$/;
const pay = z.coerce.number().positive().optional().catch(undefined);
const Item = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  title: z.string().min(1),
  redirect_url: z.url().refine((u) => new URL(u).protocol === "https:" && HOST.test(new URL(u).hostname)),
  company: z.object({ display_name: z.string().optional() }).optional().catch(undefined),
  location: z.object({ display_name: z.string().optional() }).optional().catch(undefined),
  created: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  salary_min: pay, salary_max: pay,
  salary_is_predicted: z.union([z.string(), z.number(), z.boolean()]).optional(),
});
const plain = (s: string) => s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** Turns a search response into ads; unreadable entries are dropped. */
export function parseAdzuna(json: unknown): LocalAd[] {
  return z.object({ results: z.array(z.unknown()) }).parse(json).results.flatMap((raw) => {
    const r = Item.safeParse(raw);
    if (!r.success) return [];
    const j = r.data;
    const min = j.salary_min ?? j.salary_max;
    return [{
      id: j.id, url: j.redirect_url, title: plain(j.title), company: j.company?.display_name ?? null, place: j.location?.display_name ?? null, posted: j.created.slice(0, 10),
      pay: min ? { min: Math.round(min), max: j.salary_max && j.salary_max > min ? Math.round(j.salary_max) : null, estimated: ["1", "true"].includes(String(j.salary_is_predicted)) } : null,
    }];
  });
}

let budget: RecentUse | null = null;

async function search(country: AdzunaCountry, title: string | null): Promise<LocalAd[]> {
  const env = getEnv();
  budget ??= new RecentUse([{ max: env.ADZUNA_LIMIT_MINUTE, ms: MINUTE }, { max: env.ADZUNA_LIMIT_DAY, ms: DAY }]);
  if (!budget.take("all", Date.now())) throw new AdzunaBusy("local cap reached");
  const query = new URLSearchParams({ app_id: env.ADZUNA_APP_ID ?? "", app_key: env.ADZUNA_APP_KEY ?? "", results_per_page: "50", max_days_old: "30", "content-type": "application/json", ...(title ? { what: title } : { sort_by: "date" }) });
  let res: Response;
  try {
    res = await fetch(`https://api.adzuna.com/v1/api/jobs/${ADZUNA_COUNTRIES[country]}/search/1?${query}`, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  } catch {
    throw new Error("Adzuna did not answer"); // never rethrow: the original message can hold the address, and so the key
  }
  if (res.status === 429) throw new AdzunaBusy("provider limit reached");
  if (!res.ok) throw new Error(`Adzuna returned ${res.status}`);
  return parseAdzuna(await res.json());
}

/** Cached, so repeat views cost no quota. Failures are not cached. */
export const searchAdzuna = unstable_cache(search, ["adzuna-search-v1"], { revalidate: REFRESH_SECONDS });
