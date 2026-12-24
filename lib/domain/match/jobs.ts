import { z } from "zod";
import type { Country } from "./engine";

/** One remote job ad, reduced to what the page shows. */
export const JobAdSchema = z.object({
  id: z.string(), url: z.url(), title: z.string(), company: z.string(), openTo: z.string(), posted: z.string(),
  pay: z.object({ min: z.number(), max: z.number().nullable(), currency: z.string(), period: z.string() }).nullable(),
});
export type JobAd = z.infer<typeof JobAdSchema>;
export const JobFeedSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ready"), ads: z.array(JobAdSchema) }),
  z.object({ status: z.literal("off") }),
  z.object({ status: z.literal("failed") }),
]);
export type JobFeed = z.infer<typeof JobFeedSchema>;

/** One Adzuna ad. `estimated` pay is Adzuna Jobsworth's guess, not the employer's figure. */
export const LocalAdSchema = z.object({
  id: z.string(), url: z.url(), title: z.string(), company: z.string().nullable(), place: z.string().nullable(), posted: z.string(),
  pay: z.object({ min: z.number(), max: z.number().nullable(), estimated: z.boolean() }).nullable(),
});
export type LocalAd = z.infer<typeof LocalAdSchema>;
export const LocalFeedSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ready"), ads: z.array(LocalAdSchema) }),
  z.object({ status: z.enum(["off", "busy", "failed", "uncovered"]) }),
]);
export type LocalFeed = z.infer<typeof LocalFeedSchema>;

/** Region labels that include someone living in the country. The feed's own country filter is much looser. */
const OPEN_TO: Readonly<Record<Country, ReadonlySet<string>>> = {
  BD: new Set(["bangladesh", "apac", "asia", "anywhere"]),
  IN: new Set(["india", "apac", "asia", "anywhere"]),
  GB: new Set(["uk", "united kingdom", "europe", "emea", "anywhere"]),
  US: new Set(["usa", "united states", "north america", "anywhere"]),
};
export const isOpenTo = (regions: string, country: Country) => regions.split(",").some((r) => OPEN_TO[country].has(r.trim().toLowerCase()));

const words = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, " ").trim()} `;

/** Ads whose title contains one of the role's own job titles. One-word titles such as "Manager" say too little, so they must match exactly. */
export function adsForRole(ads: readonly JobAd[], titles: readonly string[]): JobAd[] {
  const names = titles.map(words);
  return ads.filter((ad) => {
    const title = words(ad.title);
    return names.some((n) => title === n || (n.trim().includes(" ") && title.includes(n)));
  });
}

const singular = (s: string) => s.replace(/ies$/i, "y").replace(/(ch|sh|ss|x)es$/i, "$1").replace(/([^s])s$/i, "$1");

/**
 * Titles an employer would really write for a role, best first. O*NET names are plural and often lists ("A, B, and C"),
 * so those are skipped in favour of its other titles. One-word titles count only when they are the role's own name.
 */
export function advertTitles(title: string, others: readonly string[]): string[] {
  const usable = (t: string) => t !== "" && !/[,/]|\band\b|\ball other\b/i.test(t) && t.split(" ").length <= 4;
  const own = singular(title.replace(/\s*\(.*?\)/g, "").trim());
  const rest = others.map((t) => t.replace(/\s*\(.*?\)/g, "").trim()).filter((t) => usable(t) && t.includes(" "));
  return [...new Set([...(usable(own) || /^\w+ and \w+ \w+$/.test(own) ? [own] : []), ...rest])];
}

/** Ads whose title contains one of the given titles as whole words. */
export const adsTitled = (ads: readonly LocalAd[], titles: readonly string[]): LocalAd[] => {
  const names = titles.map(words);
  return ads.filter((ad) => names.some((n) => words(ad.title).includes(n)));
};
