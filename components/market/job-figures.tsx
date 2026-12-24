import { NotConnected } from "@/components/shared/not-connected";
import { IN_COUNTRY, NO_JOBS } from "@/lib/config/regions";
import type { Country } from "@/lib/domain/match/engine";

/** Job counts and salaries. Adzuna needs a key, and it does not cover Bangladesh. */
export function JobFigures({ country }: { country: Country }) {
  return (
    <NotConnected
      status={country === "BD" ? "Not available" : "Not connected"}
      rows={[["Open jobs", `Ads open now in ${IN_COUNTRY[country]}`], ["Average advertised salary", "In local currency, from ads that state pay"], ["Newest ads", "Title, employer and a link to the original"]]}
    >
      {NO_JOBS[country]}{country !== "BD" && " These would come from Adzuna, which needs a key and is not set up yet."}
    </NotConnected>
  );
}
