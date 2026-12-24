"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorState } from "@/components/shared/error-state";
import { inputClass, linkClass, panelClass } from "@/components/shared/controls";
import { LoadingState, stateActionClass } from "@/components/shared/state-panel";
import { CvImport, HeldRoles, OwnSkills } from "@/components/skills/profile-editor";
import { HOUR_CHOICES, isCountry } from "@/components/workspace/profile-controls";
import { BROWSER_PROFILE_ID, saveProfile, useBrowserProfile } from "@/components/workspace/profile-store";
import { useReference } from "@/components/workspace/use-reference";
import { COUNTRY_NAMES } from "@/lib/config/regions";
import { COUNTRY_CODES, type Profile } from "@/lib/domain/match/engine";

const BLANK: Profile = {
  id: BROWSER_PROFILE_ID, kind: "browser", name: "", headline: "", country: "BD", weeklyHours: 8, roles: [], skills: [], removed: [],
  preferences: { minZone: null, fields: [], reuseSkills: true, greenOnly: false },
};

export function NewProfile() {
  const router = useRouter();
  const existing = useBrowserProfile();
  const reference = useReference();
  const [draft, setDraft] = useState<Profile>(BLANK);
  const [problem, setProblem] = useState<string | null>(null);
  const update = (p: Partial<Profile>) => { setProblem(null); setDraft((d) => ({ ...d, ...p })); };
  if (reference.status === "error") return <ErrorState title="Occupation data did not load" reason="Check your connection, then try again." action={<button type="button" onClick={reference.retry} className={stateActionClass}>Try again</button>} />;
  if (reference.status === "loading") return <LoadingState title="Loading jobs and skills" reason="This takes a moment on the first visit." />;
  const { ref } = reference;

  const submit = () => {
    if (draft.roles.length === 0 && draft.skills.length === 0) return setProblem("Add at least one past job or one skill, so there is something to compare.");
    // Start from the preparation level already reached, so the first list is not full of far simpler jobs. It stays editable.
    const zones = draft.roles.flatMap((r) => ref.roles.get(r.soc)?.zone ?? []);
    const profile = { ...draft, name: draft.name.trim() || "Your profile", preferences: { ...draft.preferences, minZone: zones.length > 0 ? Math.max(...zones) : null } };
    if (!saveProfile(profile)) return setProblem("This browser refused to store the profile. Private mode or blocked site data can cause that.");
    router.push(`/p/${BROWSER_PROFILE_ID}/roles`);
  };

  return (
    <form className="space-y-12" onSubmit={(e) => { e.preventDefault(); submit(); }} onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
      {existing && <p className="rounded-lg border border-input bg-card p-4 text-sm">This browser already has a profile named {existing.name}. Creating a new one replaces it. <Link href={`/p/${BROWSER_PROFILE_ID}`} className={linkClass}>Open the existing profile</Link></p>}
      <section aria-labelledby="cv" className={`${panelClass} p-5`}>
        <h2 id="cv" className="text-xl font-semibold">Start from your CV</h2>
        <p className="mb-5 mt-1 max-w-[68ch] text-sm text-foreground-secondary">This finds job titles and tools named in it, and you choose what to keep. You can also skip this and fill in the form below.</p>
        <CvImport refData={ref} profile={draft} update={update} />
      </section>
      <section aria-labelledby="about">
        <h2 id="about" className="mb-4 text-xl font-semibold">About you</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <label><span className="mb-1 block text-sm font-medium">Name (optional)</span><input value={draft.name} maxLength={80} autoComplete="off" onChange={(e) => update({ name: e.target.value })} className={inputClass} /></label>
          <label><span className="mb-1 block text-sm font-medium">Country</span>
            <select value={draft.country} onChange={(e) => isCountry(e.target.value) && update({ country: e.target.value })} className={inputClass}>{COUNTRY_CODES.map((c) => <option key={c} value={c}>{COUNTRY_NAMES[c]}</option>)}</select></label>
          <label><span className="mb-1 block text-sm font-medium">Study time each week</span>
            <select value={draft.weeklyHours} onChange={(e) => update({ weeklyHours: Number(e.target.value) })} className={inputClass}>{HOUR_CHOICES.map((h) => <option key={h} value={h}>{h} hours</option>)}</select></label>
        </div>
      </section>
      <section aria-labelledby="jobs">
        <h2 id="jobs" className="text-xl font-semibold">Jobs you have held</h2>
        <p className="mb-4 mt-1 max-w-[68ch] text-sm text-foreground-secondary">Each job suggests the skills people in it usually have. You can correct those later. Leave this empty if you have not worked yet.</p>
        <HeldRoles refData={ref} profile={draft} update={update} />
      </section>
      <section aria-labelledby="skills">
        <h2 id="skills" className="text-xl font-semibold">Skills and tools</h2>
        <p className="mb-4 mt-1 max-w-[68ch] text-sm text-foreground-secondary">Add what you can already use. Tools matter most, because they are never guessed from a job title.</p>
        <OwnSkills refData={ref} profile={draft} update={update} />
      </section>
      <div>
        {problem && <p role="alert" className="mb-4 text-sm font-medium text-destructive">{problem}</p>}
        <button type="submit" className={stateActionClass}>Show my opportunities</button>
        <p className="mt-3 text-sm text-muted-foreground">Saved in this browser, and in your account if you are signed in. <Link href="/privacy" className={linkClass}>Export or delete it any time</Link></p>
      </div>
    </form>
  );
}
