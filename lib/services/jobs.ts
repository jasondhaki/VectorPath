import "server-only";
import { getEnv } from "@/lib/config/env";
import type { Country } from "@/lib/domain/match/engine";
import { isOpenTo, type JobFeed } from "@/lib/domain/match/jobs";
import { fetchJobicy } from "@/lib/integrations/jobicy/client";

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
