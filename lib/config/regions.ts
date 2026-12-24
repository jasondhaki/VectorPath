import type { Country } from "@/lib/domain/match/engine";

export const COUNTRY_NAMES: Readonly<Record<Country, string>> = { BD: "Bangladesh", IN: "India", GB: "United Kingdom", US: "United States" };

/** For use after "in": "in the United Kingdom". */
export const IN_COUNTRY: Readonly<Record<Country, string>> = { BD: "Bangladesh", IN: "India", GB: "the United Kingdom", US: "the United States" };

/** Verbatim provider messages (architecture §12.5). */
export const NO_JOBS: Readonly<Record<Country, string>> = {
  BD: "Adzuna does not publish localized job/salary feeds for BD; showing regional World Bank macroeconomic data only.",
  IN: "No job-ad source is connected yet for India, so there are no posting counts or salaries here.",
  GB: "No job-ad source is connected yet for the United Kingdom, so there are no posting counts or salaries here.",
  US: "No job-ad source is connected yet for the United States, so there are no posting counts or salaries here.",
};
export const NO_FORECAST: Partial<Record<Country, string>> = { GB: "GEP forecast unavailable for GBR" };
