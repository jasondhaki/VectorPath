import type { Country } from "@/lib/domain/match/engine";

export const COUNTRY_NAMES: Readonly<Record<Country, string>> = { BD: "Bangladesh", IN: "India", GB: "United Kingdom", US: "United States" };

/** For use after "in": "in the United Kingdom". */
export const IN_COUNTRY: Readonly<Record<Country, string>> = { BD: "Bangladesh", IN: "India", GB: "the United Kingdom", US: "the United States" };

/** Verbatim provider messages (architecture §12.5). */
export const NO_JOBS: Readonly<Record<Country, string>> = {
  BD: "Adzuna does not publish localized job/salary feeds for BD; showing regional World Bank macroeconomic data only.",
  IN: "No source of posting counts or typical salaries is connected for India, so neither is part of a score.",
  GB: "No source of posting counts or typical salaries is connected for the United Kingdom, so neither is part of a score.",
  US: "No source of posting counts or typical salaries is connected for the United States, so neither is part of a score.",
};
export const NO_FORECAST: Partial<Record<Country, string>> = { GB: "GEP forecast unavailable for GBR" };
