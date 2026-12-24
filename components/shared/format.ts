import type { RequirementCategory } from "@/types/scoring";

export const outOf100 = (unit: number) => Math.round(unit * 100);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function formatWeeks(weeks: number): string {
  if (weeks <= 0) return "No study estimated";
  return weeks < 1 ? "Under a week" : `About ${plural(Math.round(weeks), "week")}`;
}
export function formatHours(hours: number): string {
  if (hours <= 0) return "0 hours";
  return hours < 1 ? "Under an hour" : plural(Math.round(hours), "hour");
}
export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  return h === 0 ? `${min} min` : `${h} h ${min % 60} min`;
}
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDate = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`));

export const LEVELS = { 1: "Basic", 2: "Working", 3: "Strong", 4: "Expert" } as const;
/** A 0–1 level in words, on the same four steps people use to rate themselves. */
export function levelWord(level: number): string {
  if (level < 0.125) return "None yet";
  return level < 0.375 ? LEVELS[1] : level < 0.625 ? LEVELS[2] : level < 0.875 ? LEVELS[3] : LEVELS[4];
}
export const CATEGORY: Readonly<Record<RequirementCategory, string>> = {
  software: "Tools and software", knowledge: "Knowledge", essential: "Core skills", transferable: "Transferable skills",
};
export const CATEGORY_ORDER: readonly RequirementCategory[] = ["software", "knowledge", "essential", "transferable"];
export const ZONES: Readonly<Record<number, string>> = {
  1: "Little or no preparation", 2: "Some preparation", 3: "Medium preparation", 4: "Considerable preparation", 5: "Extensive preparation",
};
export const zoneText = (zone: number | null) => (zone === null ? "Preparation level unknown" : (ZONES[zone] ?? "Preparation level unknown"));
