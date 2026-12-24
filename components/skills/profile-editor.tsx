"use client";

import { X } from "lucide-react";
import { selectClass, panelClass } from "@/components/shared/controls";
import { CATEGORY, LEVELS } from "@/components/shared/format";
import type { Profile } from "@/lib/domain/match/engine";
import type { Reference } from "@/lib/domain/match/reference";
import { RolePicker, SkillPicker } from "./pickers";
import { TextMatcher } from "./text-matcher";

type Level = Profile["skills"][number]["level"];
const LEVEL_KEYS: readonly Level[] = [1, 2, 3, 4];
const toLevel = (v: string): Level => LEVEL_KEYS.find((l) => String(l) === v) ?? 2;
const YEARS = [0.5, 1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30] as const;

export function LevelSelect({ name, value, onChange }: { name: string; value: Level; onChange: (l: Level) => void }) {
  return (
    <label>
      <span className="sr-only">Your level in {name}</span>
      <select value={value} onChange={(e) => onChange(toLevel(e.target.value))} className={selectClass}>
        {LEVEL_KEYS.map((l) => <option key={l} value={l}>{LEVELS[l]}</option>)}
      </select>
    </label>
  );
}

export function RemoveButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-raised hover:text-foreground">
      <X aria-hidden className="size-4" />
      <span className="sr-only">Remove {name}</span>
    </button>
  );
}

interface Props { refData: Reference; profile: Profile; update: (p: Partial<Profile>) => void }

export function HeldRoles({ refData, profile, update }: Props) {
  return (
    <div>
      {profile.roles.length > 0 && (
        <ul className={`${panelClass} mb-4 divide-y divide-border`}>
          {profile.roles.map((r) => {
            const title = refData.roles.get(r.soc)?.title ?? r.soc;
            const years = [...new Set([...YEARS, r.years])].sort((a, b) => a - b);
            return (
              <li key={r.soc} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                <span className="min-w-48 flex-1 text-sm font-medium">{title}</span>
                <label>
                  <span className="sr-only">Years as {title}</span>
                  <select value={r.years} className={selectClass} onChange={(e) => update({ roles: profile.roles.map((x) => (x.soc === r.soc ? { ...x, years: Number(e.target.value) } : x)) })}>
                    {years.map((y) => <option key={y} value={y}>{y < 1 ? "Under a year" : y === 1 ? "1 year" : `${y} years`}</option>)}
                  </select>
                </label>
                <RemoveButton name={title} onClick={() => update({ roles: profile.roles.filter((x) => x.soc !== r.soc) })} />
              </li>
            );
          })}
        </ul>
      )}
      {profile.roles.length < 10 && (
        <RolePicker refData={refData} label="Add a job you have held" exclude={profile.roles.map((r) => r.soc)} onPick={(soc) => update({ roles: [...profile.roles, { soc, years: 2 }] })} />
      )}
    </div>
  );
}

const withSkills = (profile: Profile, skills: Profile["skills"]): Pick<Profile, "skills" | "removed"> => ({
  skills: [...profile.skills, ...skills.filter((s) => !profile.skills.some((h) => h.id === s.id))].slice(0, 200),
  removed: profile.removed.filter((id) => !skills.some((s) => s.id === id)),
});

export function OwnSkills({ refData, profile, update }: Props) {
  const have = new Set(profile.skills.map((s) => s.id));
  return (
    <div className="space-y-6">
      {profile.skills.length > 0 && (
        <ul className={`${panelClass} divide-y divide-border`}>
          {profile.skills.map((s) => {
            const skill = refData.skills.get(s.id);
            if (!skill) return null;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium">{skill.name}</p>
                  {s.quote ? <p className="mt-0.5 max-w-[68ch] break-words text-sm text-muted-foreground"><span>{profile.kind === "demo" ? "From the CV: " : "From your text: "}</span><q>{s.quote}</q></p>
                    : <p className="text-sm text-muted-foreground">{CATEGORY[skill.category]}, self-reported</p>}
                </div>
                <LevelSelect name={skill.name} value={s.level} onChange={(level) => update({ skills: profile.skills.map((x) => (x.id === s.id ? { ...x, level } : x)) })} />
                {/* Removing an explicit skill also blocks role inference, so it does not reappear as a guess. */}
                <RemoveButton name={skill.name} onClick={() => update({ skills: profile.skills.filter((x) => x.id !== s.id), removed: [...new Set([...profile.removed, s.id])] })} />
              </li>
            );
          })}
        </ul>
      )}
      <SkillPicker refData={refData} label="Add a skill or tool" exclude={have} onPick={(id) => update(withSkills(profile, [{ id, level: 2, source: "manual" }]))} />
    </div>
  );
}

/** Reads a CV file or pasted text on this device; adds only what the person confirms. */
export function CvImport({ refData, profile, update }: Props) {
  return (
    <TextMatcher
      refData={refData} label="Or paste your CV text" allowFile suggestJobs exclude={new Set(profile.skills.map((s) => s.id))} action="Find skills" confirm="Add"
      hint="Emails, phone numbers, links and address lines are stripped first. Only what you confirm is kept, each skill with its short quote."
      onConfirm={(skills, jobs) => update({
        ...withSkills(profile, skills.map((x) => ({ id: x.id, level: 2 as const, source: "cv" as const, quote: x.quote.slice(0, 400) }))),
        roles: [...profile.roles, ...jobs.filter((j) => !profile.roles.some((r) => r.soc === j.soc)).map((j) => ({ soc: j.soc, years: 2 }))].slice(0, 10),
      })}
    />
  );
}
