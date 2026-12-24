import "server-only";
import { getEnv } from "@/lib/config/env";
import type { Country } from "@/lib/domain/match/engine";
import { adsTitled, advertTitles, isOpenTo, type JobFeed, type LocalFeed } from "@/lib/domain/match/jobs";
import { AdzunaBusy, searchAdzuna } from "@/lib/integrations/adzuna/client";
import { fetchJobicy } from "@/lib/integrations/jobicy/client";
import { ROLE_TITLES } from "./demo";
import { otherTitles } from "./reference";

/** Current remote ads someone in the country may apply for. Display only: they never change a score. */
export async function remoteJobs(country: Country, now: Date): Promise<JobFeed> {
  if (getEnv().DATA_MODE !== "live") return { status: "off" };
  try {
    return { status: "ready", ads: (await fetchJobicy(country, now)).filter((ad) => isOpenTo(ad.openTo, country)) };
  } catch (e) {
    console.error("job feed failed:", e instanceof Error ? e.message : "unknown");
    return { status: "failed" };
  }
}

const SEARCHES = 2;
const SHOWN = 24;

/** Adzuna ads for a country, or for one role there. Display only: they never change a score. */
export async function localJobs(country: Country, soc: string | null): Promise<LocalFeed> {
  if (country === "BD") return { status: "uncovered" };
  const env = getEnv();
  if (env.DATA_MODE !== "live" || !env.ADZUNA_APP_ID || !env.ADZUNA_APP_KEY) return { status: "off" };
  try {
    if (!soc) return { status: "ready", ads: (await searchAdzuna(country, null)).slice(0, SHOWN) };
    const titles = advertTitles(ROLE_TITLES[soc] ?? "", otherTitles(soc));
    const found = (await Promise.all(titles.slice(0, SEARCHES).map((t) => searchAdzuna(country, t)))).flat();
    const unique = [...new Map(found.map((ad) => [ad.id, ad])).values()];
    return { status: "ready", ads: adsTitled(unique, titles).sort((a, b) => b.posted.localeCompare(a.posted)).slice(0, SHOWN) };
  } catch (e) {
    if (e instanceof AdzunaBusy) return { status: "busy" };
    console.error("Adzuna search failed:", e instanceof Error ? e.message : "unknown");
    return { status: "failed" };
  }
}
