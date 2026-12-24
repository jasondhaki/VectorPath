"use client";

import { inputClass } from "@/components/shared/controls";
import { ZONES } from "@/components/shared/format";
import { FIELDS, type Profile } from "@/lib/domain/match/engine";

type Preferences = Profile["preferences"];

/** Filters hide roles; they never change a score. */
export function PreferenceFilters({ value, onChange }: { value: Preferences; onChange: (p: Preferences) => void }) {
  const set = (patch: Partial<Preferences>) => onChange({ ...value, ...patch });
  const check = "flex min-h-11 cursor-pointer items-center gap-3 text-sm";
  return (
    <div className="space-y-5">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Preparation needed</span>
        <select value={value.minZone ?? ""} onChange={(e) => set({ minZone: e.target.value === "" ? null : Number(e.target.value) })} className={inputClass}>
          <option value="">Any amount</option>
          {[2, 3, 4, 5].map((z) => <option key={z} value={z}>{z < 5 ? `${ZONES[z]?.replace(" preparation", "")} or more` : "Extensive"}</option>)}
        </select>
      </label>
      <div>
        <label className={check}>
          <input type="checkbox" checked={value.reuseSkills} onChange={(e) => set({ reuseSkills: e.target.checked })} className="size-4 accent-primary" />
          <span>Only roles that use at least half of these skills</span>
        </label>
        <label className={check}>
          <input type="checkbox" checked={value.greenOnly} onChange={(e) => set({ greenOnly: e.target.checked })} className="size-4 accent-primary" />
          <span>Green roles only</span>
        </label>
      </div>
      {value.fields.length > 0 && <p className="text-sm text-muted-foreground">Showing {new Intl.ListFormat("en-GB").format(value.fields.map((f) => FIELDS[f] ?? f))}.</p>}
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Career fields ({value.fields.length === 0 ? "all" : value.fields.length})</summary>
        <fieldset className="mt-1">
          <legend className="sr-only">Career fields</legend>
          {value.fields.length > 0 && (
            <button type="button" onClick={() => set({ fields: [] })} className="min-h-11 text-sm font-medium underline underline-offset-4">Show every field</button>
          )}
          <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-1">
            {Object.entries(FIELDS).map(([code, name]) => (
              <label key={code} className={check}>
                <input type="checkbox" checked={value.fields.includes(code)} className="size-4 accent-primary"
                  onChange={(e) => set({ fields: e.target.checked ? [...value.fields, code] : value.fields.filter((f) => f !== code) })} />
                <span>{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </details>
    </div>
  );
}
