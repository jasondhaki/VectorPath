"use client";

import { COUNTRY_NAMES } from "@/lib/config/regions";
import { COUNTRY_CODES, type Country, type Profile } from "@/lib/domain/match/engine";
import { selectClass } from "@/components/shared/controls";

export const HOUR_CHOICES = [2, 4, 6, 8, 10, 12, 15, 20, 30, 40] as const;
export const isCountry = (v: string): v is Country => (COUNTRY_CODES as readonly string[]).includes(v);

/** Country and weekly study hours: both change every score, so they stay in reach on every page. */
export function ProfileControls({ profile, update }: { profile: Profile; update: (p: Partial<Profile>) => void }) {
  const hours = [...new Set([...HOUR_CHOICES, profile.weeklyHours])].sort((a, b) => a - b);
  return (
    <div className="flex items-center gap-2">
      <label>
        <span className="sr-only">Country</span>
        <select value={profile.country} onChange={(e) => isCountry(e.target.value) && update({ country: e.target.value })} className={selectClass}>
          {COUNTRY_CODES.map((c) => <option key={c} value={c}>{COUNTRY_NAMES[c]}</option>)}
        </select>
      </label>
      <label>
        <span className="sr-only">Study hours per week</span>
        <select value={profile.weeklyHours} onChange={(e) => update({ weeklyHours: Number(e.target.value) })} className={selectClass}>
          {hours.map((h) => <option key={h} value={h}>{h} h a week</option>)}
        </select>
      </label>
    </div>
  );
}
